import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

/**
 * Abstraksi penyimpanan file media terenkripsi (.enc).
 * Default: Local Disk (storage/uploads).
 * Untuk produksi (Cloudflare R2 / AWS S3 / Supabase Storage), cukup ganti implementasi
 * saveEncryptedBlob, readEncryptedBlob, dan deleteEncryptedBlob di file ini.
 */
const UPLOAD_DIR = path.join(process.cwd(), "storage", "uploads");

async function ensureUploadDir() {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
}

export async function saveEncryptedBlob(data: Buffer): Promise<string> {
  await ensureUploadDir();
  const storageKey = `${Date.now()}-${crypto.randomBytes(12).toString("hex")}.enc`;
  const filePath = path.join(UPLOAD_DIR, storageKey);
  await fs.writeFile(filePath, data);
  return storageKey;
}

export async function readEncryptedBlob(storageKey: string): Promise<Buffer | null> {
  // Cegah path traversal
  const safeKey = path.basename(storageKey);
  const filePath = path.join(UPLOAD_DIR, safeKey);
  try {
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}

export async function deleteEncryptedBlob(storageKey: string): Promise<void> {
  const safeKey = path.basename(storageKey);
  const filePath = path.join(UPLOAD_DIR, safeKey);
  try {
    await fs.unlink(filePath);
  } catch {
    // Abaikan jika file sudah tidak ada
  }
}
