"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, Trash2, Send } from "lucide-react";

interface VoiceRecorderProps {
  disabled?: boolean;
  accent?: string;
  accentText?: string;
  onRecordingStateChange?: (recording: boolean) => void;
  onSendVoiceNote: (blob: Blob, mimeType: string, durationSec: number) => Promise<void>;
}

export default function VoiceRecorder({
  disabled,
  accent = "#DC2626",
  accentText = "#FFFFFF",
  onRecordingStateChange,
  onSendVoiceNote,
}: VoiceRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const cancelRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current?.state === "recording") {
        cancelRef.current = true;
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const startRecording = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: 48000,
        },
      });
      const preferredType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : MediaRecorder.isTypeSupported("audio/webm")
            ? "audio/webm"
            : "audio/ogg";

      const recorder = new MediaRecorder(stream, {
        mimeType: preferredType,
        audioBitsPerSecond: 128000,
      });
      chunksRef.current = [];
      cancelRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        setRecording(false);
        onRecordingStateChange?.(false);

        const durationSec = Math.max(
          1,
          Math.round((Date.now() - startTimeRef.current) / 1000)
        );
        setSeconds(0);

        if (!cancelRef.current && chunksRef.current.length > 0) {
          const blob = new Blob(chunksRef.current, { type: preferredType });
          await onSendVoiceNote(blob, preferredType, durationSec);
        }
        chunksRef.current = [];
      };

      mediaRecorderRef.current = recorder;
      startTimeRef.current = Date.now();
      recorder.start();
      setRecording(true);
      onRecordingStateChange?.(true);

      timerRef.current = setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError("Izin mikrofon ditolak atau tidak tersedia.");
      setTimeout(() => setError(""), 3000);
    }
  };

  const stopAndSend = () => {
    cancelRef.current = false;
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    cancelRef.current = true;
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  };

  const formatSec = (s: number) => {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem.toString().padStart(2, "0")}`;
  };

  if (recording) {
    return (
      <div
        style={{ borderColor: accent }}
        className="flex-1 w-full flex items-center justify-between gap-3 bg-white/[0.08] border px-3 py-1.5 rounded-full"
      >
        <button
          type="button"
          onClick={cancelRecording}
          aria-label="Batal rekaman"
          className="w-8 h-8 rounded-full text-rose-400 hover:bg-white/10 active:scale-95 flex items-center justify-center transition shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2">
          <span
            style={{ backgroundColor: accent }}
            className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
          />
          <span className="font-tabular text-sm font-medium text-white">
            {formatSec(seconds)}
          </span>
        </div>

        <button
          type="button"
          onClick={stopAndSend}
          aria-label="Kirim Voice Note"
          style={{ backgroundColor: accent, color: accentText }}
          className="w-8 h-8 rounded-full hover:brightness-110 active:scale-95 flex items-center justify-center transition shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={startRecording}
        style={{ backgroundColor: accent, color: accentText }}
        className="w-10 h-10 rounded-full hover:brightness-110 disabled:opacity-40 flex items-center justify-center shadow-md active:scale-95 transition"
        title="Rekam Voice Note (VN) terenkripsi"
      >
        <Mic className="w-[18px] h-[18px]" />
      </button>
      {error && (
        <div className="absolute bottom-14 right-0 whitespace-nowrap bg-[#2B1A14] border border-rose-700/60 text-rose-200 text-xs px-3 py-1.5 rounded-xl shadow-lg">
          {error}
        </div>
      )}
    </div>
  );
}
