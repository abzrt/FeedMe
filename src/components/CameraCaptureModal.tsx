"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, Send, X, RotateCcw } from "lucide-react";

interface CameraCaptureModalProps {
  accent?: string;
  accentText?: string;
  onClose: () => void;
  onCapture: (blob: Blob) => Promise<void>;
}

export default function CameraCaptureModal({
  accent = "#DC2626",
  accentText = "#FFFFFF",
  onClose,
  onCapture,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [cameraError, setCameraError] = useState("");
  const [sending, setSending] = useState(false);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    let active = true;

    async function startCamera() {
      stopStream();
      setCameraError("");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        if (active) {
          setCameraError(
            "Kamera langsung tidak tersedia atau izin ditolak. Gunakan tombol di bawah untuk memotret lewat kamera HP."
          );
        }
      }
    }

    if (!previewUrl) {
      startCamera();
    }

    return () => {
      active = false;
      stopStream();
    };
  }, [facingMode, previewUrl]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const takePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        stopStream();
        setCapturedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
      },
      "image/jpeg",
      0.85
    );
  };

  const handleFallbackPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopStream();
    setCapturedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSend = async () => {
    if (!capturedBlob || sending) return;
    setSending(true);
    try {
      await onCapture(capturedBlob);
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col">
      {/* Top bar */}
      <div className="h-14 px-4 flex items-center justify-between text-white">
        <button
          type="button"
          onClick={() => {
            stopStream();
            onClose();
          }}
          className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition"
        >
          <X className="w-5 h-5" />
        </button>
        <span className="text-sm font-medium">Foto Langsung E2EE</span>
        {!previewUrl && !cameraError ? (
          <button
            type="button"
            onClick={() =>
              setFacingMode((m) => (m === "environment" ? "user" : "environment"))
            }
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition"
            title="Balik kamera"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        ) : (
          <div className="w-9" />
        )}
      </div>

      {/* Preview / Live Video */}
      <div className="flex-1 flex items-center justify-center overflow-hidden p-3">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Hasil foto"
            className="max-h-full max-w-full rounded-2xl object-contain"
          />
        ) : cameraError ? (
          <div className="text-center max-w-xs space-y-4 text-white/80">
            <Camera className="w-12 h-12 mx-auto text-amber-400" />
            <p className="text-xs leading-relaxed">{cameraError}</p>
            <input
              ref={fallbackInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFallbackPick}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fallbackInputRef.current?.click()}
              className="px-5 py-2.5 rounded-full bg-amber-500 text-black text-xs font-semibold"
            >
              Buka Kamera Perangkat
            </button>
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="max-h-full max-w-full rounded-2xl object-contain"
          />
        )}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* Bottom Controls */}
      <div className="h-24 flex items-center justify-center gap-6 pb-4">
        {previewUrl ? (
          <>
            <button
              type="button"
              onClick={() => {
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                setPreviewUrl(null);
                setCapturedBlob(null);
              }}
              className="px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-medium flex items-center gap-2 transition"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Ulangi</span>
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={handleSend}
              style={{ backgroundColor: accent, color: accentText }}
              className="px-6 py-3 rounded-full hover:brightness-110 disabled:opacity-50 text-sm font-semibold flex items-center gap-2 shadow-lg transition"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? "Mengenkripsi..." : "Kirim Foto"}</span>
            </button>
          </>
        ) : !cameraError ? (
          <button
            type="button"
            onClick={takePhoto}
            className="w-16 h-16 rounded-full border-4 border-white bg-white/20 hover:bg-white/40 active:scale-95 transition flex items-center justify-center"
            aria-label="Ambil foto"
          >
            <div className="w-12 h-12 rounded-full bg-white" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
