import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

function generateInviteCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

const roomInclude = {
  members: {
    include: {
      user: {
        select: {
          id: true,
          username: true,
          name: true,
          publicKey: true,
        },
      },
    },
  },
  messages: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    select: {
      id: true,
      type: true,
      createdAt: true,
      senderId: true,
    },
  },
};

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rooms = await prisma.room.findMany({
    where: {
      members: {
        some: { userId: user.id },
      },
    },
    include: roomInclude,
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({ rooms });
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!user.username) {
    return NextResponse.json(
      { error: "Anda wajib mengatur username terlebih dahulu sebelum memulai chat." },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();
    const mode = String(body?.mode || "username");

    // 1. Mulai chat 1-on-1 berdasarkan @username lawan bicara
    if (mode === "username") {
      const peerUsername = String(body?.peerUsername || "")
        .trim()
        .toLowerCase()
        .replace(/^@+/, "");

      if (!peerUsername) {
        return NextResponse.json(
          { error: "Masukkan username lawan bicara." },
          { status: 400 }
        );
      }
      if (peerUsername === user.username) {
        return NextResponse.json(
          { error: "Tidak dapat membuat ruang chat dengan username sendiri." },
          { status: 400 }
        );
      }

      const peer = await prisma.user.findUnique({
        where: { username: peerUsername },
      });

      if (!peer) {
        return NextResponse.json(
          {
            error: `Username @${peerUsername} tidak ditemukan. Pastikan lawan bicara sudah mengatur username-nya di FeedMe.`,
          },
          { status: 404 }
        );
      }

      const existingRooms = await prisma.room.findMany({
        where: {
          AND: [
            { members: { some: { userId: user.id } } },
            { members: { some: { userId: peer.id } } },
          ],
        },
        include: roomInclude,
      });

      const exactRoom = existingRooms.find((r) => r.members.length === 2);
      if (exactRoom) {
        return NextResponse.json({ room: exactRoom, created: false });
      }

      const room = await prisma.room.create({
        data: {
          inviteCode: generateInviteCode(),
          members: {
            create: [{ userId: user.id }, { userId: peer.id }],
          },
        },
        include: roomInclude,
      });

      return NextResponse.json({ room, created: true });
    }

    // 2. Buat room baru dengan kode undangan rahasia
    if (mode === "invite") {
      const room = await prisma.room.create({
        data: {
          inviteCode: generateInviteCode(),
          members: {
            create: [{ userId: user.id }],
          },
        },
        include: roomInclude,
      });

      return NextResponse.json({ room, created: true });
    }

    // 3. Gabung ke room rahasia menggunakan kode undangan
    if (mode === "join") {
      const inviteCode = String(body?.inviteCode || "").trim().toUpperCase();
      if (!inviteCode) {
        return NextResponse.json(
          { error: "Masukkan kode undangan rahasia." },
          { status: 400 }
        );
      }

      const targetRoom = await prisma.room.findUnique({
        where: { inviteCode },
        include: { members: true },
      });

      if (!targetRoom) {
        return NextResponse.json(
          { error: "Kode undangan tidak ditemukan atau tidak valid." },
          { status: 404 }
        );
      }

      const alreadyMember = targetRoom.members.some((m) => m.userId === user.id);
      if (!alreadyMember && targetRoom.members.length >= 2) {
        return NextResponse.json(
          { error: "Ruang rahasia 1-on-1 ini sudah penuh (maksimal 2 orang)." },
          { status: 403 }
        );
      }

      if (!alreadyMember) {
        await prisma.roomMember.create({
          data: {
            roomId: targetRoom.id,
            userId: user.id,
          },
        });
      }

      const updatedRoom = await prisma.room.findUnique({
        where: { id: targetRoom.id },
        include: roomInclude,
      });

      return NextResponse.json({ room: updatedRoom, joined: !alreadyMember });
    }

    return NextResponse.json({ error: "Mode tidak dikenali." }, { status: 400 });
  } catch (err) {
    console.error("POST /api/rooms error:", err);
    return NextResponse.json(
      { error: "Gagal memproses ruang chat rahasia." },
      { status: 500 }
    );
  }
}
