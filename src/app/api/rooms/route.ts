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
          email: true,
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

  try {
    const body = await request.json();
    const mode = String(body?.mode || "email");

    // 1. Mulai chat 1-on-1 berdasarkan email lawan bicara
    if (mode === "email") {
      const peerEmail = String(body?.peerEmail || "").trim().toLowerCase();
      if (!peerEmail) {
        return NextResponse.json(
          { error: "Masukkan alamat email lawan bicara." },
          { status: 400 }
        );
      }
      if (peerEmail === user.email) {
        return NextResponse.json(
          { error: "Tidak dapat membuat ruang chat dengan email sendiri." },
          { status: 400 }
        );
      }

      const peer = await prisma.user.findUnique({
        where: { email: peerEmail },
      });

      if (!peer) {
        return NextResponse.json(
          {
            error:
              "Email tersebut belum pernah masuk ke aplikasi. Anda bisa membuat Kode Undangan Rahasia agar mereka bergabung.",
          },
          { status: 404 }
        );
      }

      // Cek apakah room 1-on-1 antara keduanya sudah ada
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

    // 2. Buat room baru dengan kode undangan rahasia (menunggu lawan bicara)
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
