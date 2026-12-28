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
      <div className="flex items-center gap-2 bg-[#3A2218] border border-[#C68B59]/50 px-3 py-1.5 rounded-full shadow-md">
        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
        <span className="text-xs font-mono text-[#F6EDE6] min-w-[36px]">
          {formatSec(seconds)}
        </span>
        <button
          type="button"
          onClick={cancelRecording}
          className="p-1.5 rounded-full text-[#B79F8E] hover:text-rose-400 hover:bg-[#261D17] transition"
          title="Batal rekaman"
        >
          <Trash2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={stopAndSend}
          className="p-1.5 rounded-full bg-[#C68B59] hover:bg-[#D69E6B] text-[#140F0C] transition flex items-center gap-1 text-xs px-2.5 font-semibold"
          title="Kirim Voice Note terenkripsi"
        >
          <Square className="w-2.5 h-2.5 fill-current" />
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
        className="w-11 h-11 rounded-full bg-gradient-to-br from-[#C68B59] to-[#9E6538] hover:from-[#D49A68] hover:to-[#B57B48] disabled:opacity-40 text-[#140F0C] flex items-center justify-center shadow-md transition"
        title="Rekam Voice Note (VN) terenkripsi"
      >
        <Mic className="w-5 h-5" />
      </button>
      {error && (
        <div className="absolute bottom-14 right-0 whitespace-nowrap bg-[#2B1A14] border border-rose-700/60 text-rose-200 text-xs px-3 py-1.5 rounded-xl shadow-lg">
          {error}
        </div>
      )}
    </div>
  );
}
