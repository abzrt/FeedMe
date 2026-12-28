import http from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { prisma } from "./src/lib/db";
import {
  parseCookieFromHeader,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "./src/lib/session";
import { burnRoomMessages, cleanupExpiredMessages } from "./src/lib/cleanup";

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = http.createServer((req, res) => {
    handle(req, res);
  });

  const io = new SocketIOServer(httpServer, {
    path: "/api/socket",
    cors: {
      origin: true,
      credentials: true,
    },
  });

  // Autentikasi Socket.IO menggunakan HttpOnly JWT cookie
  io.use(async (socket, nextMiddleware) => {
    try {
      const token = parseCookieFromHeader(
        socket.handshake.headers.cookie,
        SESSION_COOKIE_NAME
      );
      if (!token) {
        return nextMiddleware(new Error("Unauthorized"));
      }
      const payload = await verifySessionToken(token);
      if (!payload) {
        return nextMiddleware(new Error("Invalid session"));
      }
      socket.data.userId = payload.userId;
      socket.data.email = payload.email;
      nextMiddleware();
    } catch {
      nextMiddleware(new Error("Auth error"));
    }
  });

  io.on("connection", async (socket) => {
    const userId: string = socket.data.userId;
    socket.join(`user:${userId}`);

    // Gabung otomatis ke semua room milik user
    const memberships = await prisma.roomMember.findMany({
      where: { userId },
      select: { roomId: true },
    });
    for (const m of memberships) {
      socket.join(`room:${m.roomId}`);
    }

    socket.on("room:join", async (roomId: string) => {
      if (typeof roomId !== "string") return;
      const member = await prisma.roomMember.findUnique({
        where: { roomId_userId: { roomId, userId } },
      });
      if (member) {
        socket.join(`room:${roomId}`);
      }
    });

    socket.on("room:sync", async (roomId: string) => {
      if (typeof roomId !== "string") return;
      const room = await prisma.room.findUnique({
        where: { id: roomId },
        include: {
          members: {
            include: {
              user: {
                select: { id: true, username: true, name: true, publicKey: true },
              },
            },
          },
        },
      });
      if (!room) return;
      for (const m of room.members) {
        io.to(`user:${m.userId}`).emit("room:updated", room);
      }
    });

    socket.on(
      "message:send",
      async (
        payload: {
          roomId: string;
          type: "text" | "image" | "audio" | "video";
          ciphertext: string;
          iv: string;
          mediaId?: string;
          ttlSeconds?: number;
        },
        ack?: (res: { ok: boolean; error?: string; message?: unknown }) => void
      ) => {
        try {
          const { roomId, type, ciphertext, iv, mediaId, ttlSeconds = 0 } = payload;
          const member = await prisma.roomMember.findUnique({
            where: { roomId_userId: { roomId, userId } },
          });
          if (!member) {
            ack?.({ ok: false, error: "Bukan anggota ruang chat." });
            return;
          }

          const safeTtl = Math.max(0, Math.min(86400, Number(ttlSeconds) || 0));
          const expiresAt =
            safeTtl > 0 ? new Date(Date.now() + safeTtl * 1000) : null;

          const message = await prisma.message.create({
            data: {
              roomId,
              senderId: userId,
              type: ["text", "image", "audio", "video"].includes(type)
                ? type
                : "text",
              ciphertext,
              iv,
              mediaId: mediaId || null,
              ttlSeconds: safeTtl,
              expiresAt,
            },
            include: {
              sender: {
                select: { id: true, name: true, username: true },
              },
              media: {
                select: {
                  id: true,
                  mimeType: true,
                  iv: true,
                  size: true,
                  duration: true,
                },
              },
            },
          });

          await prisma.room.update({
            where: { id: roomId },
            data: { updatedAt: new Date() },
          });

          io.to(`room:${roomId}`).emit("message:new", message);

          // Pastikan user yang baru bergabung juga tahu ada room baru
          const members = await prisma.roomMember.findMany({
            where: { roomId },
            select: { userId: true },
          });
          for (const m of members) {
            io.to(`user:${m.userId}`).emit("room:activity", { roomId });
          }

          ack?.({ ok: true, message });
        } catch (err) {
          console.error("message:send error:", err);
          ack?.({ ok: false, error: "Gagal mengirim pesan." });
        }
      }
    );

    socket.on(
      "message:typing",
      (payload: { roomId: string; isTyping: boolean; activity?: "typing" | "recording" }) => {
        if (!payload?.roomId) return;
        socket.to(`room:${payload.roomId}`).emit("message:typing", {
          roomId: payload.roomId,
          userId,
          isTyping: Boolean(payload.isTyping),
          activity: payload.activity || "typing",
        });
      }
    );

    socket.on(
      "room:ttl",
      async (payload: { roomId: string; defaultTtl: number }) => {
        if (!payload?.roomId) return;
        const member = await prisma.roomMember.findUnique({
          where: { roomId_userId: { roomId: payload.roomId, userId } },
        });
        if (!member) return;
        const safeTtl = Math.max(0, Math.min(86400, Number(payload.defaultTtl) || 0));
        await prisma.room.update({
          where: { id: payload.roomId },
          data: { defaultTtl: safeTtl },
        });
        io.to(`room:${payload.roomId}`).emit("room:ttl_updated", {
          roomId: payload.roomId,
          defaultTtl: safeTtl,
        });
      }
    );

    socket.on("room:burn", async (roomId: string) => {
      if (typeof roomId !== "string") return;
      const member = await prisma.roomMember.findUnique({
        where: { roomId_userId: { roomId, userId } },
      });
      if (!member) return;
      await burnRoomMessages(roomId);
      io.to(`room:${roomId}`).emit("room:burned", { roomId });
    });
  });

  // Pembersihan otomatis pesan menghilang (self-destruct) setiap 3 detik
  setInterval(async () => {
    try {
      const removed = await cleanupExpiredMessages();
      if (removed.length > 0) {
        const byRoom = new Map<string, string[]>();
        for (const item of removed) {
          const list = byRoom.get(item.roomId) || [];
          list.push(item.id);
          byRoom.set(item.roomId, list);
        }
        for (const [roomId, messageIds] of byRoom.entries()) {
          io.to(`room:${roomId}`).emit("message:expired", {
            roomId,
            messageIds,
          });
        }
      }
    } catch (err) {
      console.error("cleanupExpiredMessages interval error:", err);
    }
  }, 3000);

  httpServer.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
  });
});
