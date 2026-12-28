import { getSupabase } from "./supabase";
import { deleteEncryptedBlob } from "./storage";

/**
 * Menghapus semua pesan yang sudah melewati expires_at beserta file media fisik (.enc).
 */
export async function cleanupExpiredMessages(roomId?: string): Promise<number> {
  const supabase = getSupabase();
  const nowIso = new Date().toISOString();

  let query = supabase
    .from("messages")
    .select("id, media_id, media:media_files(id, storage_key)")
    .not("expires_at", "is", null)
    .lte("expires_at", nowIso);

  if (roomId) {
    query = query.eq("room_id", roomId);
  }

  const { data: expired } = await query;
  if (!expired || expired.length === 0) return 0;

  const msgIds: string[] = [];
  const mediaIds: string[] = [];

  for (const row of expired) {
    msgIds.push(row.id);
    const media = Array.isArray(row.media) ? row.media[0] : row.media;
    if (media?.storage_key) {
      await deleteEncryptedBlob(media.storage_key);
      mediaIds.push(media.id);
    }
  }

  await supabase.from("messages").delete().in("id", msgIds);
  if (mediaIds.length > 0) {
    await supabase.from("media_files").delete().in("id", mediaIds);
  }

  return msgIds.length;
}

/**
 * Menghapus seluruh pesan & file media fisik di dalam satu room (Burn Chat).
 */
export async function burnRoomMessages(roomId: string): Promise<void> {
  const supabase = getSupabase();
  const { data: messages } = await supabase
    .from("messages")
    .select("id, media:media_files(id, storage_key)")
    .eq("room_id", roomId);

  const mediaIds: string[] = [];
  for (const row of messages || []) {
    const media = Array.isArray(row.media) ? row.media[0] : row.media;
    if (media?.storage_key) {
      await deleteEncryptedBlob(media.storage_key);
      mediaIds.push(media.id);
    }
  }

  await supabase.from("messages").delete().eq("room_id", roomId);
  if (mediaIds.length > 0) {
    await supabase.from("media_files").delete().in("id", mediaIds);
  }
}
