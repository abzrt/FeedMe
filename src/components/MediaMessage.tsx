"use client";

import React, { useEffect, useState } from "react";
import { Eye, EyeOff, Film, Loader2, Lock, Mic } from "lucide-react";
import { decryptBinary } from "@/lib/crypto";
import type { MediaMeta } from "@/types/chat";

interface MediaMessageProps {
  type: "image" | "audio" | "video";
  media: MediaMeta;
  sharedKey: CryptoKey | null;
}

export default function MediaMessage({
  type,
  media,
  sharedKey,
}: MediaMessageProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState(type === "audio");

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    async function loadAndDecrypt() {
      if (!sharedKey) return;
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/media/${media.id}`);
        if (!res.ok) {
          throw new Error(
            res.status === 410
              ? "Media telah kedaluwarsa."
              : "Gagal mengambil media terenkripsi."
          );
        }
        const encryptedBuf = await res.arrayBuffer();
        const decryptedBlob = await decryptBinary(
          sharedKey,
          encryptedBuf,
          media.iv,
          media.mimeType
        );
        createdUrl = URL.createObjectURL(decryptedBlob);
        if (!cancelled) {
          setObjectUrl(createdUrl);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Tidak dapat mendekripsi media."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAndDecrypt();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [media.id, media.iv, media.mimeType, sharedKey]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-300 py-2">
        <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
        <span>Mendekripsi {type === "audio" ? "Voice Note" : type === "video" ? "Video" : "Foto"}...</span>
      </div>
    );
  }

  if (error || !objectUrl) {
    return (
      <div className="flex items-center gap-2 text-xs text-rose-300 py-1.5">
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span>{error || "Menunggu kunci E2EE..."}</span>
      </div>
    );
  }

  if (type === "audio") {
    return (
      <div className="flex flex-col gap-1.5 min-w-[220px]">
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
          <Mic className="w-3.5 h-3.5" />
          <span>
            Voice Note Terenkripsi
            {media.duration ? ` • ${Math.round(media.duration)}d` : ""}
          </span>
        </div>
        <audio
          controls
          src={objectUrl}
          className="w-full h-9 accent-emerald-500"
        />
      </div>
    );
  }

  if (type === "image") {
    return (
      <div className="relative rounded-xl overflow-hidden max-w-[280px] bg-slate-950/60">
        <img
          src={objectUrl}
          alt="Foto terenkripsi"
          onClick={() => setRevealed((r) => !r)}
          className={`w-full max-h-72 object-cover cursor-pointer transition-all duration-300 ${
            revealed ? "blur-0" : "blur-xl scale-105 brightness-50"
          }`}
        />
        {!revealed && (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-white bg-black/25 hover:bg-black/35 transition"
          >
            <Eye className="w-5 h-5 text-emerald-400" />
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-900/80 border border-slate-700">
              Ketuk untuk lihat foto
            </span>
          </button>
        )}
        {revealed && (
          <button
            type="button"
            onClick={() => setRevealed(false)}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 transition"
            title="Sembunyikan (blur)"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  }

  // Video
  return (
    <div className="relative rounded-xl overflow-hidden max-w-[300px] bg-black">
      {!revealed ? (
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="w-64 h-40 flex flex-col items-center justify-center gap-2 bg-slate-900/90 hover:bg-slate-800 text-slate-200 transition p-4"
        >
          <Film className="w-7 h-7 text-emerald-400" />
          <span className="text-xs font-medium">Ketuk untuk putar Video E2EE</span>
          <span className="text-[11px] text-slate-400">
            {(media.size / (1024 * 1024)).toFixed(2)} MB
          </span>
        </button>
      ) : (
        <div className="relative">
          <video
            src={objectUrl}
            controls
            playsInline
            className="w-full max-h-72 bg-black"
          />
          <button
            type="button"
            onClick={() => setRevealed(false)}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 transition"
            title="Sembunyikan video"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
