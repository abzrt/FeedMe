"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, Square, Trash2, Send } from "lucide-react";

interface VoiceRecorderProps {
  disabled?: boolean;
  onRecordingStateChange?: (recording: boolean) => void;
  onSendVoiceNote: (blob: Blob, mimeType: string, durationSec: number) => Promise<void>;
}

export default function VoiceRecorder({
  disabled,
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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "audio/ogg";

      const recorder = new MediaRecorder(stream, { mimeType: preferredType });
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
      <div className="flex items-center gap-2 bg-rose-500/15 border border-rose-500/40 px-3 py-1.5 rounded-xl">
        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
        <span className="text-xs font-mono text-rose-200 min-w-[38px]">
          {formatSec(seconds)}
        </span>
        <button
          type="button"
          onClick={cancelRecording}
          className="p-1.5 rounded-lg text-slate-300 hover:text-rose-400 hover:bg-slate-800 transition"
          title="Batal rekaman"
        >
          <Trash2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={stopAndSend}
          className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition flex items-center gap-1 text-xs px-2.5"
          title="Kirim Voice Note terenkripsi"
        >
          <Square className="w-3 h-3 fill-current" />
          <Send className="w-3.5 h-3.5" />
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
        className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 hover:text-emerald-400 transition"
        title="Rekam Voice Note (VN) terenkripsi"
      >
        <Mic className="w-4 h-4" />
      </button>
      {error && (
        <div className="absolute bottom-12 left-0 whitespace-nowrap bg-rose-950 border border-rose-700 text-rose-200 text-xs px-2.5 py-1.5 rounded-lg shadow-lg">
          {error}
        </div>
      )}
    </div>
  );
}
