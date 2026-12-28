import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { readEncryptedBlob } from "@/lib/storage";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ mediaId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { mediaId } = await context.params;
  const media = await prisma.mediaFile.findUnique({
    where: { id: mediaId },
    include: {
      message: {
        select: {
          roomId: true,
          expiresAt: true,
        },
      },
    },
  });

  if (!media || !media.message) {
    return NextResponse.json({ error: "Media tidak ditemukan." }, { status: 404 });
  }

  if (media.message.expiresAt && media.message.expiresAt <= new Date()) {
    return NextResponse.json({ error: "Media telah kedaluwarsa." }, { status: 410 });
  }

  const membership = await prisma.roomMember.findUnique({
    where: {
      roomId_userId: {
        roomId: media.message.roomId,
        userId: user.id,
      },
    },
  });

  if (!membership) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const buffer = await readEncryptedBlob(media.storageKey);
  if (!buffer) {
    return NextResponse.json({ error: "File media tidak tersedia." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Cache-Control": "no-store",
    },
  });
}
