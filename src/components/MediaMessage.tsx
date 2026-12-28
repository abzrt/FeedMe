"use client";

import React, { useEffect, useState } from "react";
import { Eye, EyeOff, Film, Loader2, Lock, Mic, X, ZoomIn, ZoomOut } from "lucide-react";
import { decryptBinary } from "@/lib/crypto";
import type { MediaMeta } from "@/types/chat";

interface MediaMessageProps {
  type: "image" | "audio" | "video";
  media: MediaMeta;
  sharedKey: CryptoKey | null;
  accent?: string;
  surface?: string;
}

export default function MediaMessage({
  type,
  media,
  sharedKey,
  accent = "#DC2626",
  surface = "#242424",
}: MediaMessageProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState(type === "audio");
  const [fullscreen, setFullscreen] = useState(false);
  const [zoomed, setZoomed] = useState(false);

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
      <div className="flex items-center gap-2 text-xs text-white/80 py-2">
        <Loader2 style={{ color: accent }} className="w-4 h-4 animate-spin" />
        <span>
          Mendekripsi {type === "audio" ? "Voice Note" : type === "video" ? "Video" : "Foto"}...
        </span>
      </div>
    );
  }

  if (error || !objectUrl) {
    return (
      <div className="flex items-center gap-2 text-xs text-rose-200 py-1.5">
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span>{error || "Menunggu kunci E2EE..."}</span>
      </div>
    );
  }

  if (type === "audio") {
    return (
      <div className="flex flex-col gap-1.5 min-w-[230px]">
        <div
          style={{ color: accent }}
          className="flex items-center gap-1.5 text-[11px] font-medium"
        >
          <Mic className="w-3.5 h-3.5" />
          <span>
            Voice Note E2EE
            {media.duration ? ` • ${Math.round(media.duration)}d` : ""}
          </span>
        </div>
        <audio
          controls
          src={objectUrl}
          style={{ accentColor: accent }}
          className="w-full h-9"
        />
      </div>
    );
  }

  if (type === "image") {
    return (
      <>
        <div
          style={{ backgroundColor: surface }}
          className="relative rounded-2xl overflow-hidden max-w-[280px]"
        >
          <img
            src={objectUrl}
            alt="Foto terenkripsi"
            onClick={() => {
              if (!revealed) {
                setRevealed(true);
              } else {
                setZoomed(false);
                setFullscreen(true);
              }
            }}
            className={`w-full max-h-72 object-cover cursor-pointer transition-all duration-300 ${
              revealed ? "blur-0" : "blur-xl scale-105 brightness-50"
            }`}
          />
          {!revealed && (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-white bg-black/35 hover:bg-black/50 transition"
            >
              <Eye style={{ color: accent }} className="w-5 h-5" />
              <span className="text-xs font-medium px-3 py-1 rounded-full bg-black/75 border border-white/15">
                Ketuk untuk lihat foto
              </span>
            </button>
          )}
          {revealed && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRevealed(false);
              }}
              className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white hover:bg-black transition"
              title="Sembunyikan (blur)"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Fullscreen Lightbox saat foto di-tap */}
        {fullscreen && (
          <div
            onClick={() => setFullscreen(false)}
            className="fixed inset-0 z-50 bg-black/95 backdrop-blur-sm flex flex-col"
          >
            <div className="h-14 px-4 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setZoomed((z) => !z);
                }}
                aria-label={zoomed ? "Perkecil foto" : "Perbesar foto"}
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
              >
                {zoomed ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                aria-label="Tutup foto"
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto flex items-center justify-center p-4">
              <img
                src={objectUrl}
                alt="Pratinjau foto terenkripsi"
                onClick={(e) => {
                  e.stopPropagation();
                  setZoomed((z) => !z);
                }}
                className={`rounded-xl transition-transform duration-200 cursor-zoom-in ${
                  zoomed
                    ? "scale-150 cursor-zoom-out max-w-none"
                    : "max-h-full max-w-full object-contain"
                }`}
              />
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div
      style={{ backgroundColor: surface }}
      className="relative rounded-2xl overflow-hidden max-w-[300px]"
    >
      {!revealed ? (
        <button
          type="button"
          onClick={() => setRevealed(true)}
          style={{ backgroundColor: surface }}
          className="w-64 h-40 flex flex-col items-center justify-center gap-2 hover:brightness-110 text-white transition p-4"
        >
          <Film style={{ color: accent }} className="w-7 h-7" />
          <span className="text-xs font-medium">Ketuk untuk putar Video E2EE</span>
          <span className="text-[11px] opacity-70">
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
            className="absolute top-2 right-2 p-1.5 rounded-full bg-[#140F0C]/70 text-[#F6EDE6] hover:bg-[#140F0C] transition"
            title="Sembunyikan video"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
