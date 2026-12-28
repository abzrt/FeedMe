import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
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

    const media = await prisma.mediaFile.create({
      data: {
        storageKey,
        mimeType,
        iv,
        size: buffer.length,
        duration: Number.isFinite(duration) ? duration : null,
      },
      select: {
        id: true,
        mimeType: true,
        iv: true,
        size: true,
        duration: true,
      },
    });

    return NextResponse.json({ media });
  } catch (err) {
    console.error("POST /api/media error:", err);
    return NextResponse.json(
      { error: "Gagal mengunggah media terenkripsi." },
      { status: 500 }
    );
  }
}
