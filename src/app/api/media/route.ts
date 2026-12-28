import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import { saveEncryptedBlob } from "@/lib/storage";

const MAX_MEDIA_BYTES = 50 * 1024 * 1024; // 50 MB

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const iv = String(formData.get("iv") || "");
    const mimeType = String(formData.get("mimeType") || "application/octet-stream");
    const durationRaw = formData.get("duration");
    const duration =
      durationRaw !== null && durationRaw !== "" ? Number(durationRaw) : null;

    if (!(file instanceof Blob) || !iv) {
      return NextResponse.json(
        { error: "File terenkripsi dan IV wajib disertakan." },
        { status: 400 }
      );
    }

    if (file.size > MAX_MEDIA_BYTES) {
      return NextResponse.json(
        { error: "Ukuran file melebihi batas maksimal 50 MB." },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const storageKey = await saveEncryptedBlob(buffer);

    const supabase = getSupabase();
    const { data: media, error } = await supabase
      .from("media_files")
      .insert({
        storage_key: storageKey,
        mime_type: mimeType,
        iv,
        size: buffer.length,
        duration: Number.isFinite(duration) ? duration : null,
      })
      .select("id, mime_type, iv, size, duration")
      .single();

    if (error || !media) throw error;

    return NextResponse.json({
      media: {
        id: media.id,
        mimeType: media.mime_type,
        iv: media.iv,
        size: media.size,
        duration: media.duration ?? null,
      },
    });
  } catch (err) {
    console.error("POST /api/media error:", err);
    return NextResponse.json(
      { error: "Gagal mengunggah media terenkripsi." },
      { status: 500 }
    );
  }
}
