import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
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
  const supabase = getSupabase();

  const { data: media } = await supabase
    .from("media_files")
    .select("id, storage_key")
    .eq("id", mediaId)
    .maybeSingle();

  if (!media) {
    return NextResponse.json({ error: "Media tidak ditemukan." }, { status: 404 });
  }

  const { data: message } = await supabase
    .from("messages")
    .select("room_id, expires_at")
    .eq("media_id", mediaId)
    .maybeSingle();

  if (!message) {
    return NextResponse.json({ error: "Media tidak ditemukan." }, { status: 404 });
  }

  if (message.expires_at && new Date(message.expires_at) <= new Date()) {
    return NextResponse.json({ error: "Media telah kedaluwarsa." }, { status: 410 });
  }

  const { data: membership } = await supabase
    .from("room_members")
    .select("id")
    .eq("room_id", message.room_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const buffer = await readEncryptedBlob(media.storage_key);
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
