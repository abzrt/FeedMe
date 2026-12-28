import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { del, put } from "@vercel/blob";

/**
 * Abstraksi penyimpanan file media terenkripsi (.enc).
 * - Produksi (Vercel): menggunakan Vercel Blob (BLOB_READ_WRITE_TOKEN)
 * - Lokal (Dev): fallback ke disk lokal (storage/uploads)
 */
const UPLOAD_DIR = path.join(process.cwd(), "storage", "uploads");

function useVercelBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export async function saveEncryptedBlob(data: Buffer): Promise<string> {
  const filename = `${Date.now()}-${crypto.randomBytes(12).toString("hex")}.enc`;

  if (useVercelBlob()) {
    const blob = await put(`feedme-media/${filename}`, data, {
      access: "public",
      contentType: "application/octet-stream",
      addRandomSuffix: false,
    });
    return blob.url;
  }

  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, filename), data);
  return filename;
}

export async function readEncryptedBlob(storageKey: string): Promise<Buffer | null> {
  if (storageKey.startsWith("http://") || storageKey.startsWith("https://")) {
    try {
      const res = await fetch(storageKey, { cache: "no-store" });
      if (!res.ok) return null;
      return Buffer.from(await res.arrayBuffer());
    } catch {
      return null;
    }
  }

  const safeKey = path.basename(storageKey);
  try {
    return await fs.readFile(path.join(UPLOAD_DIR, safeKey));
  } catch {
    return null;
  }
}

export async function deleteEncryptedBlob(storageKey: string): Promise<void> {
  if (storageKey.startsWith("http://") || storageKey.startsWith("https://")) {
    if (useVercelBlob()) {
      try {
        await del(storageKey);
      } catch {
        // Abaikan jika blob sudah terhapus
      }
    }
    return;
  }

  const safeKey = path.basename(storageKey);
  try {
    await fs.unlink(path.join(UPLOAD_DIR, safeKey));
  } catch {
    // Abaikan jika file sudah tidak ada
  }
}
