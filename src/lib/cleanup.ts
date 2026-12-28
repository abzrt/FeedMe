import { prisma } from "./db";
import { deleteEncryptedBlob } from "./storage";

/**
 * Menghapus semua pesan yang sudah melewati expiresAt beserta file media fisik (.enc).
 * Mengembalikan daftar { id, roomId } yang dihapus agar Socket.IO bisa menyiarkan penghapusan.
 */
export async function cleanupExpiredMessages(): Promise<
  Array<{ id: string; roomId: string }>
> {
  const now = new Date();
  const expired = await prisma.message.findMany({
    where: {
      expiresAt: {
        lte: now,
      },
    },
    select: {
      id: true,
      roomId: true,
      media: {
        select: {
          id: true,
          storageKey: true,
        },
      },
    },
  });

  if (expired.length === 0) return [];

  for (const msg of expired) {
    if (msg.media) {
      await deleteEncryptedBlob(msg.media.storageKey);
    }
  }

  const msgIds = expired.map((m) => m.id);
  const mediaIds = expired
    .map((m) => m.media?.id)
    .filter((id): id is string => Boolean(id));

  await prisma.message.deleteMany({
    where: { id: { in: msgIds } },
  });

  if (mediaIds.length > 0) {
    await prisma.mediaFile.deleteMany({
      where: { id: { in: mediaIds } },
    });
  }

  return expired.map((m) => ({ id: m.id, roomId: m.roomId }));
}

/**
 * Menghapus seluruh pesan & file media fisik di dalam satu room (Burn Chat).
 */
export async function burnRoomMessages(roomId: string): Promise<void> {
  const messages = await prisma.message.findMany({
    where: { roomId },
    select: {
      media: {
        select: {
          id: true,
          storageKey: true,
        },
      },
    },
  });

  for (const msg of messages) {
    if (msg.media) {
      await deleteEncryptedBlob(msg.media.storageKey);
    }
  }

  const mediaIds = messages
    .map((m) => m.media?.id)
    .filter((id): id is string => Boolean(id));

  await prisma.message.deleteMany({ where: { roomId } });

  if (mediaIds.length > 0) {
    await prisma.mediaFile.deleteMany({ where: { id: { in: mediaIds } } });
  }
}
