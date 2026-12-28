import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import { cleanupExpiredMessages } from "@/lib/cleanup";

interface RawMessageRow {
  id: string;
  room_id: string;
  sender_id: string;
  type: "text" | "image" | "audio" | "video";
  ciphertext: string;
  iv: string;
  media_id: string | null;
  ttl_seconds: number;
  expires_at: string | null;
  created_at: string;
  sender:
    | { id: string; name: string; username: string | null }
    | Array<{ id: string; name: string; username: string | null }>
    | null;
  media:
    | {
        id: string;
        mime_type: string;
        iv: string;
        size: number;
        duration: number | null;
      }
    | Array<{
        id: string;
        mime_type: string;
        iv: string;
        size: number;
        duration: number | null;
      }>
    | null;
}

function formatMessage(row: RawMessageRow) {
  const sender = Array.isArray(row.sender) ? row.sender[0] : row.sender;
  const media = Array.isArray(row.media) ? row.media[0] : row.media;

  return {
    id: row.id,
    roomId: row.room_id,
    senderId: row.sender_id,
    type: row.type,
    ciphertext: row.ciphertext,
    iv: row.iv,
    mediaId: row.media_id,
    ttlSeconds: row.ttl_seconds,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    sender: sender
      ? { id: sender.id, name: sender.name, username: sender.username ?? null }
      : { id: row.sender_id, name: "Pengguna", username: null },
    media: media
      ? {
          id: media.id,
          mimeType: media.mime_type,
          iv: media.iv,
          size: media.size,
          duration: media.duration ?? null,
        }
      : null,
  };
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ roomId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { roomId } = await context.params;
  const supabase = getSupabase();

  const { data: membership } = await supabase
    .from("room_members")
    .select("id")
    .eq("room_id", roomId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await cleanupExpiredMessages(roomId);

  const { data: rows } = await supabase
    .from("messages")
    .select(
      `id, room_id, sender_id, type, ciphertext, iv, media_id, ttl_seconds, expires_at, created_at,
       sender:users(id, name, username),
       media:media_files(id, mime_type, iv, size, duration)`
    )
    .eq("room_id", roomId)
    .order("created_at", { ascending: true });

  return NextResponse.json({
    messages: (rows || []).map((r) => formatMessage(r as unknown as RawMessageRow)),
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ roomId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { roomId } = await context.params;
  const supabase = getSupabase();

  const { data: membership } = await supabase
    .from("room_members")
    .select("id")
    .eq("room_id", roomId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const type = ["text", "image", "audio", "video"].includes(body?.type)
      ? body.type
      : "text";
    const ciphertext = String(body?.ciphertext || "");
    const iv = String(body?.iv || "");
    const mediaId = typeof body?.mediaId === "string" ? body.mediaId : null;
    const safeTtl = Math.max(0, Math.min(86400, Number(body?.ttlSeconds) || 0));
    const expiresAt =
      safeTtl > 0 ? new Date(Date.now() + safeTtl * 1000).toISOString() : null;

    if (!ciphertext || !iv) {
      return NextResponse.json(
        { error: "Payload terenkripsi tidak lengkap." },
        { status: 400 }
      );
    }

    const { data: inserted, error } = await supabase
      .from("messages")
      .insert({
        room_id: roomId,
        sender_id: user.id,
        type,
        ciphertext,
        iv,
        media_id: mediaId,
        ttl_seconds: safeTtl,
        expires_at: expiresAt,
      })
      .select(
        `id, room_id, sender_id, type, ciphertext, iv, media_id, ttl_seconds, expires_at, created_at,
         sender:users(id, name, username),
         media:media_files(id, mime_type, iv, size, duration)`
      )
      .single();

    if (error || !inserted) throw error;

    await supabase
      .from("rooms")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", roomId);

    return NextResponse.json({
      ok: true,
      message: formatMessage(inserted as unknown as RawMessageRow),
    });
  } catch (err) {
    console.error("POST /api/rooms/[roomId]/messages error:", err);
    return NextResponse.json(
      { error: "Gagal mengirim pesan terenkripsi." },
      { status: 500 }
    );
  }
}
