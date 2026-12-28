"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  EyeOff,
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
} from "lucide-react";
import { getRealtimeClient } from "@/lib/realtime";
import type { ChatUser } from "@/types/chat";

export interface CallPeer {
  id: string;
  name: string;
  username: string | null;
}

export interface OutgoingCallRequest {
  callId: string;
  peer: CallPeer;
  roomId: string;
  callType: "audio" | "video";
}

interface CallOverlayProps {
  currentUser: ChatUser;
  accent: string;
  outgoingRequest: OutgoingCallRequest | null;
  onClearOutgoing: () => void;
  onPanicExit: () => void;
}

type CallState = "idle" | "calling" | "incoming" | "connected";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ],
};

function getInitials(name?: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function CallOverlay({
  currentUser,
  accent,
  outgoingRequest,
  onClearOutgoing,
  onPanicExit,
}: CallOverlayProps) {
  const [callState, setCallState] = useState<CallState>("idle");
  const [callType, setCallType] = useState<"audio" | "video">("audio");
  const [peer, setPeer] = useState<CallPeer | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [durationSec, setDurationSec] = useState(0);
  const [statusNote, setStatusNote] = useState("");

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const activeCallIdRef = useRef<string | null>(null);
  const activePeerIdRef = useRef<string | null>(null);
  const pendingOfferSdpRef = useRef<RTCSessionDescriptionInit | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopRingtone = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
  }, []);

  const playGentleBeep = useCallback((freq = 520, durationMs = 240) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + durationMs / 1000
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationMs / 1000);
      setTimeout(() => ctx.close().catch(() => {}), durationMs + 80);
    } catch {
      // Abaikan jika autoplay diblokir browser
    }
  }, []);

  const startRingtone = useCallback(
    (incoming: boolean) => {
      stopRingtone();
      const pulse = () => {
        if (incoming) {
          playGentleBeep(660, 180);
          setTimeout(() => playGentleBeep(880, 220), 210);
        } else {
          playGentleBeep(440, 320);
        }
      };
      pulse();
      ringIntervalRef.current = setInterval(pulse, 2200);
    },
    [playGentleBeep, stopRingtone]
  );

  // Kirim sinyal WebRTC ke channel inbox milik target user
  const sendSignal = useCallback(
    async (targetUserId: string, event: string, payload: Record<string, unknown>) => {
      const rt = getRealtimeClient();
      if (!rt) return;
      const ch = rt.channel(`feedme-call-user-${targetUserId}`);
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, 1500);
        ch.subscribe((status) => {
          if (status === "SUBSCRIBED") {
            clearTimeout(timeout);
            resolve();
          }
        });
      });
      await ch.send({
        type: "broadcast",
        event,
        payload,
      });
      setTimeout(() => {
        rt.removeChannel(ch);
      }, 400);
    },
    []
  );

  const cleanupCall = useCallback(() => {
    stopRingtone();
    pcRef.current?.close();
    pcRef.current = null;

    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    remoteStreamRef.current = null;

    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

    activeCallIdRef.current = null;
    activePeerIdRef.current = null;
    pendingOfferSdpRef.current = null;
    pendingIceRef.current = [];

    setCallState("idle");
    setPeer(null);
    setMuted(false);
    setCameraOff(false);
    setDurationSec(0);
    setStatusNote("");
    onClearOutgoing();
  }, [onClearOutgoing, stopRingtone]);

  const createPeerConnection = useCallback(
    (targetUserId: string, callId: string) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendSignal(targetUserId, "call:ice", {
            callId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      pc.ontrack = (ev) => {
        ev.streams[0]?.getTracks().forEach((track) => {
          remoteStream.addTrack(track);
        });
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          remoteVideoRef.current.play().catch(() => {});
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          remoteAudioRef.current.play().catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          stopRingtone();
          setCallState("connected");
          setStatusNote("");
        } else if (
          pc.connectionState === "disconnected" ||
          pc.connectionState === "failed" ||
          pc.connectionState === "closed"
        ) {
          cleanupCall();
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [cleanupCall, sendSignal, stopRingtone]
  );

  // Mulai panggilan keluar saat outgoingRequest berubah
  useEffect(() => {
    if (!outgoingRequest) return;
    if (activeCallIdRef.current) return;

    let cancelled = false;

    async function initiateCall() {
      const { callId, peer: targetPeer, roomId, callType: type } = outgoingRequest!;
      activeCallIdRef.current = callId;
      activePeerIdRef.current = targetPeer.id;
      setPeer(targetPeer);
      setCallType(type);
      setCallState("calling");
      setStatusNote("Memanggil...");

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            sampleRate: 48000,
          },
          video: type === "video" ? { facingMode: "user" } : false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current && type === "video") {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }

        const pc = createPeerConnection(targetPeer.id, callId);
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        startRingtone(false);

        await sendSignal(targetPeer.id, "call:offer", {
          callId,
          roomId,
          callType: type,
          sdp: offer,
          fromUser: {
            id: currentUser.id,
            name: currentUser.name,
            username: currentUser.username,
          },
        });
      } catch {
        alert("Izin mikrofon/kamera diperlukan untuk melakukan panggilan.");
        cleanupCall();
      }
    }

    initiateCall();
    return () => {
      cancelled = true;
    };
  }, [
    outgoingRequest,
    cleanupCall,
    createPeerConnection,
    currentUser.id,
    currentUser.name,
    currentUser.username,
    sendSignal,
    startRingtone,
  ]);

  // Dengarkan panggilan masuk & sinyal WebRTC di channel pribadi user
  useEffect(() => {
    const rt = getRealtimeClient();
    if (!rt) return;

    const channel: RealtimeChannel = rt.channel(
      `feedme-call-user-${currentUser.id}`,
      { config: { broadcast: { self: false } } }
    );

    channel
      .on("broadcast", { event: "call:offer" }, ({ payload }) => {
        if (!payload?.callId || !payload?.fromUser?.id || !payload?.sdp) return;
        // Jika sedang dalam panggilan lain, tolak otomatis
        if (activeCallIdRef.current) {
          sendSignal(payload.fromUser.id, "call:reject", {
            callId: payload.callId,
            reason: "busy",
          });
          return;
        }

        activeCallIdRef.current = payload.callId;
        activePeerIdRef.current = payload.fromUser.id;
        pendingOfferSdpRef.current = payload.sdp;
        pendingIceRef.current = [];
        setPeer(payload.fromUser);
        setCallType(payload.callType === "video" ? "video" : "audio");
        setCallState("incoming");
        setStatusNote(
          payload.callType === "video"
            ? "Panggilan Video Masuk • E2EE"
            : "Panggilan Suara Masuk • E2EE"
        );
        startRingtone(true);
      })
      .on("broadcast", { event: "call:answer" }, async ({ payload }) => {
        if (
          !payload?.callId ||
          payload.callId !== activeCallIdRef.current ||
          !pcRef.current ||
          !payload.sdp
        ) {
          return;
        }
        try {
          stopRingtone();
          await pcRef.current.setRemoteDescription(
            new RTCSessionDescription(payload.sdp)
          );
          for (const ice of pendingIceRef.current) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(ice));
          }
          pendingIceRef.current = [];
          setCallState("connected");
          setStatusNote("");
        } catch {
          cleanupCall();
        }
      })
      .on("broadcast", { event: "call:ice" }, async ({ payload }) => {
        if (!payload?.callId || payload.callId !== activeCallIdRef.current) return;
        if (!payload.candidate) return;
        if (pcRef.current?.remoteDescription) {
          try {
            await pcRef.current.addIceCandidate(
              new RTCIceCandidate(payload.candidate)
            );
          } catch {
            // Abaikan kandidat ICE usang
          }
        } else {
          pendingIceRef.current.push(payload.candidate);
        }
      })
      .on("broadcast", { event: "call:reject" }, ({ payload }) => {
        if (payload?.callId !== activeCallIdRef.current) return;
        setStatusNote(
          payload.reason === "busy" ? "Sedang sibuk..." : "Panggilan ditolak"
        );
        setTimeout(() => cleanupCall(), 900);
      })
      .on("broadcast", { event: "call:end" }, ({ payload }) => {
        if (payload?.callId !== activeCallIdRef.current) return;
        cleanupCall();
      })
      .subscribe();

    return () => {
      rt.removeChannel(channel);
    };
  }, [cleanupCall, currentUser.id, sendSignal, startRingtone, stopRingtone]);

  // Timer durasi panggilan saat terhubung
  useEffect(() => {
    if (callState !== "connected") return;
    const t = setInterval(() => setDurationSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [callState]);

  // Pastikan media streams dibersihkan saat unmount
  useEffect(() => {
    return () => {
      stopRingtone();
      pcRef.current?.close();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [stopRingtone]);

  const handleAcceptCall = async () => {
    const callId = activeCallIdRef.current;
    const peerId = activePeerIdRef.current;
    const offerSdp = pendingOfferSdpRef.current;
    if (!callId || !peerId || !offerSdp) return;

    stopRingtone();
    setStatusNote("Menyambungkan...");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 48000,
        },
        video: callType === "video" ? { facingMode: "user" } : false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current && callType === "video") {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }

      const pc = createPeerConnection(peerId, callId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(offerSdp));
      for (const ice of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(ice));
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await sendSignal(peerId, "call:answer", {
        callId,
        sdp: answer,
      });
      setCallState("connected");
      setStatusNote("");
    } catch {
      alert("Gagal mengakses mikrofon/kamera untuk menerima panggilan.");
      handleRejectOrEnd();
    }
  };

  const handleRejectOrEnd = () => {
    const callId = activeCallIdRef.current;
    const peerId = activePeerIdRef.current;
    if (callId && peerId) {
      sendSignal(
        peerId,
        callState === "incoming" ? "call:reject" : "call:end",
        { callId }
      );
    }
    cleanupCall();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = () => {
    const next = !cameraOff;
    setCameraOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const flipCamera = async () => {
    if (callType !== "video" || !pcRef.current || !localStreamRef.current) return;
    const nextMode = facingMode === "user" ? "environment" : "user";
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextMode } },
        audio: false,
      });
      const newTrack = newStream.getVideoTracks()[0];
      const sender = pcRef.current
        .getSenders()
        .find((s) => s.track?.kind === "video");
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
        localStreamRef.current.getVideoTracks().forEach((t) => t.stop());
        const combined = new MediaStream([
          ...localStreamRef.current.getAudioTracks(),
          newTrack,
        ]);
        localStreamRef.current = combined;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = combined;
        }
        setFacingMode(nextMode);
      }
    } catch {
      // Abaikan jika perangkat hanya punya 1 kamera
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  if (callState === "idle") {
    return <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />;
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#0D0D0D] text-white flex flex-col justify-between overflow-hidden">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Video Remote Fullscreen jika Video Call */}
      {callType === "video" && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="absolute inset-0 w-full h-full object-cover bg-black"
        />
      )}

      {/* Video Lokal PiP */}
      {callType === "video" && !cameraOff && (
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className="absolute top-16 right-4 z-20 w-28 h-40 rounded-2xl object-cover border border-white/20 shadow-2xl bg-black"
        />
      )}

      {/* Top Bar: Panic Exit & E2EE Badge */}
      <div className="relative z-20 px-5 pt-5 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            handleRejectOrEnd();
            onPanicExit();
          }}
          className="h-9 px-3 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md text-xs font-medium flex items-center gap-1.5 transition"
          title="Tutup panggilan & kembali ke FeedMe Berita"
        >
          <EyeOff className="w-3.5 h-3.5 text-rose-300" />
          <span>Panic</span>
        </button>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/10 text-[11px] text-white/80">
          <Lock style={{ color: accent }} className="w-3 h-3" />
          <span>WebRTC E2EE</span>
        </div>

        <div className="w-16" />
      </div>

      {/* Center Caller Info (untuk Voice Call atau saat sedang memanggil/dering masuk) */}
      {(callType === "audio" || callState !== "connected") && (
        <div className="relative z-10 flex flex-col items-center text-center px-6 my-auto">
          <div className="relative mb-6">
            {callState !== "connected" && (
              <span
                style={{ borderColor: accent }}
                className="absolute -inset-3 rounded-full border-2 opacity-40 animate-ping"
              />
            )}
            <div
              style={{
                background: `linear-gradient(135deg, ${accent}, #181818)`,
              }}
              className="w-28 h-28 rounded-full flex items-center justify-center text-3xl font-bold shadow-2xl border border-white/15"
            >
              {getInitials(peer?.name)}
            </div>
          </div>

          <h2 className="text-2xl font-bold tracking-tight">
            {peer?.name || "Pengguna"}
          </h2>
          {peer?.username && (
            <p className="font-tabular text-xs text-white/60 mt-1">
              @{peer.username}
            </p>
          )}

          <p className="font-tabular text-sm text-white/80 mt-3">
            {callState === "connected"
              ? formatDuration(durationSec)
              : statusNote || "Menyambungkan..."}
          </p>
        </div>
      )}

      {/* Timer kecil di atas saat Video Call terhubung */}
      {callType === "video" && callState === "connected" && (
        <div className="relative z-20 flex justify-center mt-2">
          <span className="font-tabular px-3.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-xs font-medium">
            {peer?.name} • {formatDuration(durationSec)}
          </span>
        </div>
      )}

      {/* Bottom Pill Controls ala iPhone */}
      <div className="relative z-20 pb-10 pt-4 px-6 flex items-center justify-center">
        {callState === "incoming" ? (
          <div className="flex items-center gap-12">
            <button
              type="button"
              onClick={handleRejectOrEnd}
              className="flex flex-col items-center gap-2"
            >
              <span className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 flex items-center justify-center shadow-xl transition">
                <PhoneOff className="w-7 h-7" />
              </span>
              <span className="text-xs text-white/80">Tolak</span>
            </button>

            <button
              type="button"
              onClick={handleAcceptCall}
              className="flex flex-col items-center gap-2"
            >
              <span className="w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 flex items-center justify-center shadow-xl transition">
                {callType === "video" ? (
                  <Video className="w-7 h-7" />
                ) : (
                  <Phone className="w-7 h-7" />
                )}
              </span>
              <span className="text-xs text-white/80">Angkat</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-4 px-5 py-3 rounded-full bg-white/10 backdrop-blur-xl border border-white/10 shadow-2xl">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Aktifkan mikrofon" : "Bisukan mikrofon"}
              className={`w-12 h-12 rounded-full flex items-center justify-center active:scale-95 transition ${
                muted ? "bg-white text-black" : "bg-white/15 hover:bg-white/25 text-white"
              }`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {callType === "video" && (
              <>
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={cameraOff ? "Nyalakan kamera" : "Matikan kamera"}
                  className={`w-12 h-12 rounded-full flex items-center justify-center active:scale-95 transition ${
                    cameraOff
                      ? "bg-white text-black"
                      : "bg-white/15 hover:bg-white/25 text-white"
                  }`}
                >
                  {cameraOff ? (
                    <VideoOff className="w-5 h-5" />
                  ) : (
                    <Video className="w-5 h-5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={flipCamera}
                  aria-label="Balik kamera"
                  className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center active:scale-95 transition"
                >
                  <RefreshCw className="w-5 h-5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleRejectOrEnd}
              aria-label="Akhiri panggilan"
              className="w-14 h-12 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center active:scale-95 shadow-lg transition"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
