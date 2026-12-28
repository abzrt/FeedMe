"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  ShieldCheck,
  ShieldAlert,
  Plus,
  Send,
  Paperclip,
  Flame,
  Timer,
  EyeOff,
  LogOut,
  Copy,
  Check,
  KeyRound,
  Mail,
  Users,
  X,
  Loader2,
  Lock,
} from "lucide-react";
import {
  computeKeyFingerprint,
  decryptText,
  deriveSharedAesKey,
  encryptBinary,
  encryptText,
} from "@/lib/crypto";
import type { ChatRoom, ChatUser, EncryptedMessage } from "@/types/chat";
import VoiceRecorder from "./VoiceRecorder";
import MediaMessage from "./MediaMessage";

interface SecretChatAppProps {
  user: ChatUser;
  privateKey: CryptoKey;
  onPanicExit: () => void;
  onLogout: () => void;
}

const TTL_OPTIONS = [
  { label: "Permanen", value: 0 },
  { label: "15 detik", value: 15 },
  { label: "1 menit", value: 60 },
  { label: "5 menit", value: 300 },
  { label: "1 jam", value: 3600 },
];

export default function SecretChatApp({
  user,
  privateKey,
  onPanicExit,
  onLogout,
}: SecretChatAppProps) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<EncryptedMessage[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [sharedKey, setSharedKey] = useState<CryptoKey | null>(null);
  const [peerFingerprint, setPeerFingerprint] = useState<string>("");

  const [textInput, setTextInput] = useState("");
  const [sending, setSending] = useState(false);
  const [ttlSeconds, setTtlSeconds] = useState<number>(0);
  const [peerTyping, setPeerTyping] = useState<null | "typing" | "recording">(null);

  // Modal buat/gabung ruang chat baru
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatTab, setNewChatTab] = useState<"email" | "invite" | "join">("email");
  const [peerEmailInput, setPeerEmailInput] = useState("");
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [modalError, setModalError] = useState("");
  const [modalLoading, setModalLoading] = useState(false);

  // Privasi: Auto-Blur & Copy Invite Code
  const [autoBlur, setAutoBlur] = useState(true);
  const [windowBlurred, setWindowBlurred] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  const socketRef = useRef<Socket | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastEscRef = useRef<number>(0);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) || null,
    [rooms, activeRoomId]
  );

  const peerUser = useMemo(() => {
    if (!activeRoom) return null;
    const other = activeRoom.members.find((m) => m.userId !== user.id);
    return other?.user || null;
  }, [activeRoom, user.id]);

  // Shortcut Panic Exit: tekan Esc 2x cepat
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const now = Date.now();
        if (now - lastEscRef.current < 600) {
          onPanicExit();
        }
        lastEscRef.current = now;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onPanicExit]);

  // Auto-Blur saat tab/jendela kehilangan fokus
  useEffect(() => {
    if (!autoBlur) {
      setWindowBlurred(false);
      return;
    }
    const handleBlur = () => setWindowBlurred(true);
    const handleFocus = () => setWindowBlurred(false);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
    };
  }, [autoBlur]);

  // Tick 1 detik untuk countdown pesan self-destruct
  useEffect(() => {
    const interval = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const loadRooms = useCallback(async () => {
    const res = await fetch("/api/rooms");
    if (res.ok) {
      const data = await res.json();
      setRooms(data.rooms || []);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  // Koneksi Socket.IO
  useEffect(() => {
    const socket = io({
      path: "/api/socket",
      withCredentials: true,
    });
    socketRef.current = socket;

    socket.on("message:new", (msg: EncryptedMessage) => {
      setMessages((prev) => {
        if (msg.roomId !== activeRoomId) return prev;
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
      loadRooms();
    });

    socket.on(
      "message:expired",
      (payload: { roomId: string; messageIds: string[] }) => {
        setMessages((prev) =>
          prev.filter((m) => !payload.messageIds.includes(m.id))
        );
      }
    );

    socket.on("room:burned", (payload: { roomId: string }) => {
      if (payload.roomId === activeRoomId) {
        setMessages([]);
        setDecryptedMap({});
      }
    });

    socket.on(
      "room:ttl_updated",
      (payload: { roomId: string; defaultTtl: number }) => {
        setRooms((prev) =>
          prev.map((r) =>
            r.id === payload.roomId ? { ...r, defaultTtl: payload.defaultTtl } : r
          )
        );
        if (payload.roomId === activeRoomId) {
          setTtlSeconds(payload.defaultTtl);
        }
      }
    );

    socket.on("room:updated", (updatedRoom: ChatRoom) => {
      setRooms((prev) => {
        const exists = prev.some((r) => r.id === updatedRoom.id);
        if (!exists) return [updatedRoom, ...prev];
        return prev.map((r) => (r.id === updatedRoom.id ? updatedRoom : r));
      });
    });

    socket.on("room:activity", () => {
      loadRooms();
    });

    socket.on(
      "message:typing",
      (payload: {
        roomId: string;
        userId: string;
        isTyping: boolean;
        activity: "typing" | "recording";
      }) => {
        if (payload.roomId === activeRoomId && payload.userId !== user.id) {
          setPeerTyping(payload.isTyping ? payload.activity : null);
        }
      }
    );

    return () => {
      socket.disconnect();
    };
  }, [activeRoomId, loadRooms, user.id]);

  // Saat activeRoom berubah: derive shared AES key & muat riwayat pesan
  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setDecryptedMap({});
    setPeerTyping(null);

    if (!activeRoom) {
      setSharedKey(null);
      setPeerFingerprint("");
      return;
    }

    setTtlSeconds(activeRoom.defaultTtl || 0);
    socketRef.current?.emit("room:join", activeRoom.id);

    async function initRoomCryptoAndMessages() {
      if (peerUser?.publicKey) {
        try {
          const key = await deriveSharedAesKey(privateKey, peerUser.publicKey);
          const fp = await computeKeyFingerprint(peerUser.publicKey);
          if (!cancelled) {
            setSharedKey(key);
            setPeerFingerprint(fp);
          }
        } catch {
          if (!cancelled) setSharedKey(null);
        }
      } else {
        if (!cancelled) {
          setSharedKey(null);
          setPeerFingerprint("");
        }
      }

      const res = await fetch(`/api/rooms/${activeRoom!.id}/messages`);
      if (res.ok && !cancelled) {
        const data = await res.json();
        setMessages(data.messages || []);
      }
    }

    initRoomCryptoAndMessages();
    return () => {
      cancelled = true;
    };
  }, [activeRoom, peerUser?.publicKey, privateKey]);

  // Dekripsi semua ciphertext pesan saat messages atau sharedKey berubah
  useEffect(() => {
    if (!sharedKey || messages.length === 0) return;
    let cancelled = false;

    async function decryptAll() {
      const updates: Record<string, string> = {};
      for (const msg of messages) {
        if (decryptedMap[msg.id] !== undefined) continue;
        try {
          updates[msg.id] = await decryptText(sharedKey!, msg.ciphertext, msg.iv);
        } catch {
          updates[msg.id] = "[Pesan terenkripsi dengan kunci perangkat lain]";
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setDecryptedMap((prev) => ({ ...prev, ...updates }));
      }
    }

    decryptAll();
    return () => {
      cancelled = true;
    };
  }, [messages, sharedKey, decryptedMap]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleTypingChange = (val: string) => {
    setTextInput(val);
    if (!activeRoomId || !socketRef.current) return;
    socketRef.current.emit("message:typing", {
      roomId: activeRoomId,
      isTyping: val.length > 0,
      activity: "typing",
    });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socketRef.current?.emit("message:typing", {
        roomId: activeRoomId,
        isTyping: false,
        activity: "typing",
      });
    }, 1500);
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || !activeRoomId || !sharedKey || sending) return;

    setSending(true);
    try {
      const { ciphertext, iv } = await encryptText(sharedKey, trimmed);
      socketRef.current?.emit(
        "message:send",
        {
          roomId: activeRoomId,
          type: "text",
          ciphertext,
          iv,
          ttlSeconds,
        },
        (res: { ok: boolean }) => {
          if (res?.ok) {
            setTextInput("");
          }
          setSending(false);
        }
      );
      socketRef.current?.emit("message:typing", {
        roomId: activeRoomId,
        isTyping: false,
        activity: "typing",
      });
    } catch {
      setSending(false);
    }
  };

  const sendEncryptedMedia = async (
    blob: Blob,
    mediaType: "image" | "audio" | "video",
    mimeType: string,
    caption: string,
    durationSec?: number
  ) => {
    if (!activeRoomId || !sharedKey) return;
    setSending(true);
    try {
      const plainBuffer = await blob.arrayBuffer();
      const { encryptedBlob, iv: mediaIv } = await encryptBinary(
        sharedKey,
        plainBuffer
      );

      const form = new FormData();
      form.append("file", encryptedBlob, "media.enc");
      form.append("iv", mediaIv);
      form.append("mimeType", mimeType);
      if (durationSec !== undefined) {
        form.append("duration", String(durationSec));
      }

      const uploadRes = await fetch("/api/media", {
        method: "POST",
        body: form,
      });
      if (!uploadRes.ok) {
        const err = await uploadRes.json().catch(() => ({}));
        alert(err.error || "Gagal mengunggah media.");
        setSending(false);
        return;
      }

      const { media } = await uploadRes.json();
      const { ciphertext, iv } = await encryptText(sharedKey, caption);

      socketRef.current?.emit(
        "message:send",
        {
          roomId: activeRoomId,
          type: mediaType,
          ciphertext,
          iv,
          mediaId: media.id,
          ttlSeconds,
        },
        () => {
          setSending(false);
        }
      );
    } catch {
      setSending(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    if (!isImage && !isVideo) {
      alert("Pilih file foto (JPG/PNG/WebP) atau video (MP4/WebM).");
      return;
    }

    await sendEncryptedMedia(
      file,
      isImage ? "image" : "video",
      file.type,
      file.name
    );
  };

  const handleCreateOrJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError("");
    setModalLoading(true);
    try {
      const payload =
        newChatTab === "email"
          ? { mode: "email", peerEmail: peerEmailInput.trim() }
          : newChatTab === "invite"
            ? { mode: "invite" }
            : { mode: "join", inviteCode: inviteCodeInput.trim() };

      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Gagal memproses ruang chat.");
        return;
      }

      await loadRooms();
      setActiveRoomId(data.room.id);
      socketRef.current?.emit("room:join", data.room.id);
      socketRef.current?.emit("room:sync", data.room.id);

      setShowNewChat(false);
      setPeerEmailInput("");
      setInviteCodeInput("");
    } catch {
      setModalError("Gagal menghubungi server.");
    } finally {
      setModalLoading(false);
    }
  };

  const handleBurnChat = () => {
    if (!activeRoomId) return;
    if (
      !confirm(
        "Hapus permanen semua pesan, foto, VN, dan video di ruang ini untuk kedua belah pihak?"
      )
    ) {
      return;
    }
    socketRef.current?.emit("room:burn", activeRoomId);
  };

  const handleTtlChange = (newTtl: number) => {
    setTtlSeconds(newTtl);
    if (activeRoomId) {
      socketRef.current?.emit("room:ttl", {
        roomId: activeRoomId,
        defaultTtl: newTtl,
      });
    }
  };

  const formatRemaining = (expiresAt: string) => {
    const diffSec = Math.max(
      0,
      Math.ceil((new Date(expiresAt).getTime() - nowTick) / 1000)
    );
    if (diffSec < 60) return `${diffSec}d`;
    const m = Math.floor(diffSec / 60);
    const s = diffSec % 60;
    return `${m}m ${s}d`;
  };

  return (
    <div
      className={`h-screen w-screen bg-[#090d16] text-slate-100 flex overflow-hidden transition-all duration-200 ${
        windowBlurred ? "blur-xl select-none" : ""
      }`}
    >
      {/* Sidebar */}
      <aside className="w-80 max-w-[320px] bg-[#0f1624] border-r border-slate-800/80 flex flex-col shrink-0">
        {/* Profil & Panic Exit */}
        <div className="p-4 border-b border-slate-800/80">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">
                  {user.name}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {user.email}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onPanicExit}
              className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center gap-1 transition shrink-0"
              title="Kembali instan ke Google Berita (atau tekan Esc 2x)"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Panic</span>
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setModalError("");
                setShowNewChat(true);
              }}
              className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Chat Rahasia Baru</span>
            </button>
          </div>
        </div>

        {/* Daftar Ruang Chat */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {rooms.length === 0 ? (
            <div className="text-center py-10 px-4 text-xs text-slate-500">
              Belum ada percakapan rahasia. Klik{" "}
              <span className="text-slate-300 font-medium">Chat Rahasia Baru</span>{" "}
              untuk memulai.
            </div>
          ) : (
            rooms.map((room) => {
              const peer = room.members.find((m) => m.userId !== user.id)?.user;
              const isSelected = room.id === activeRoomId;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setActiveRoomId(room.id)}
                  className={`w-full text-left p-3 rounded-xl transition flex items-center justify-between gap-2 ${
                    isSelected
                      ? "bg-emerald-500/15 border border-emerald-500/30"
                      : "hover:bg-slate-800/60 border border-transparent"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {peer ? peer.name : `Menunggu (${room.inviteCode})`}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {peer ? peer.email : "Bagikan kode undangan rahasia"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {room.defaultTtl > 0 && (
                      <Timer className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    <Lock className="w-3.5 h-3.5 text-emerald-400/80" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Privasi */}
        <div className="p-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoBlur}
              onChange={(e) => setAutoBlur(e.target.checked)}
              className="accent-emerald-500 rounded"
            />
            <span>Auto-Blur</span>
          </label>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1 text-slate-400 hover:text-rose-400 transition"
            title="Keluar sesi akun"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Area Chat Utama */}
      <main className="flex-1 flex flex-col min-w-0 bg-[#090d16]">
        {!activeRoom ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mb-4">
              <ShieldCheck className="w-8 h-8 text-emerald-400" />
            </div>
            <h2 className="text-lg font-semibold text-white">
              FeedMe — Chat Terenkripsi End-to-End
            </h2>
            <p className="text-xs text-slate-400 max-w-sm mt-2 leading-relaxed">
              Pesan teks, foto, voice note, dan video dienkripsi langsung di browser
              Anda sebelum dikirim. Tekan <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">Esc</kbd>{" "}
              2x kapan saja untuk langsung menyamar kembali ke Google Berita.
            </p>
          </div>
        ) : (
          <>
            {/* Header Ruang Chat */}
            <header className="h-16 px-5 border-b border-slate-800/80 bg-[#0d1320] flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-white truncate">
                    {peerUser
                      ? peerUser.name
                      : `Ruang Undangan • ${activeRoom.inviteCode}`}
                  </h2>
                  {sharedKey ? (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      title={`E2EE Key Fingerprint: ${peerFingerprint}`}
                    >
                      <Lock className="w-2.5 h-2.5" />
                      E2EE
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      <ShieldAlert className="w-2.5 h-2.5" />
                      Menunggu Kunci
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {peerTyping === "recording"
                    ? "Sedang merekam voice note..."
                    : peerTyping === "typing"
                      ? "Sedang mengetik..."
                      : peerUser
                        ? `${peerUser.email}${peerFingerprint ? ` • FP: ${peerFingerprint.slice(0, 11)}` : ""}`
                        : "Bagikan kode undangan agar lawan bicara bergabung"}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!peerUser && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeRoom.inviteCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1.5 transition"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span className="font-mono">{activeRoom.inviteCode}</span>
                  </button>
                )}

                {/* Selector Timer Self-Destruct */}
                <div className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700/80 rounded-lg px-2 py-1">
                  <Timer className="w-3.5 h-3.5 text-amber-400" />
                  <select
                    value={ttlSeconds}
                    onChange={(e) => handleTtlChange(Number(e.target.value))}
                    className="bg-transparent text-xs text-slate-200 outline-none cursor-pointer"
                    title="Timer pesan menghilang otomatis"
                  >
                    {TTL_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        className="bg-slate-900 text-slate-100"
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Tombol Burn Chat */}
                <button
                  type="button"
                  onClick={handleBurnChat}
                  className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 transition"
                  title="Burn Chat: hapus permanen seluruh pesan & media di ruang ini"
                >
                  <Flame className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Daftar Pesan */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {!sharedKey ? (
                <div className="max-w-md mx-auto my-12 p-5 rounded-2xl bg-slate-900/80 border border-slate-800 text-center">
                  <KeyRound className="w-7 h-7 text-amber-400 mx-auto mb-2.5" />
                  <p className="text-sm font-medium text-white">
                    Menunggu Pertukaran Kunci E2EE
                  </p>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                    {!peerUser
                      ? `Bagikan kode undangan "${activeRoom.inviteCode}" ke lawan bicara. Enkripsi aktif otomatis begitu mereka bergabung.`
                      : "Lawan bicara belum mengaktifkan kunci perangkat. Minta mereka membuka ruang chat ini sekali."}
                  </p>
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-12 text-xs text-slate-500">
                  Belum ada pesan. Semua teks, foto, VN, dan video di sini terenkripsi
                  End-to-End.
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderId === user.id;
                  const plainText = decryptedMap[msg.id] ?? "Mendekripsi...";

                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 space-y-2 ${
                          isMine
                            ? "bg-emerald-600/25 border border-emerald-500/35 text-slate-100 rounded-br-sm"
                            : "bg-slate-800/85 border border-slate-700/70 text-slate-100 rounded-bl-sm"
                        }`}
                      >
                        {msg.media && msg.type !== "text" && (
                          <MediaMessage
                            type={msg.type}
                            media={msg.media}
                            sharedKey={sharedKey}
                          />
                        )}

                        {msg.type === "text" && (
                          <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                            {plainText}
                          </p>
                        )}

                        <div className="flex items-center justify-end gap-2 text-[10px] text-slate-400">
                          {msg.expiresAt && (
                            <span className="inline-flex items-center gap-0.5 text-amber-300 font-mono">
                              <Timer className="w-2.5 h-2.5" />
                              {formatRemaining(msg.expiresAt)}
                            </span>
                          )}
                          <span>
                            {new Date(msg.createdAt).toLocaleTimeString("id-ID", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer Input */}
            <div className="p-3.5 border-t border-slate-800/80 bg-[#0d1320]">
              <form
                onSubmit={handleSendText}
                className="flex items-center gap-2"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={handleFilePick}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={!sharedKey || sending}
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 hover:text-emerald-400 transition"
                  title="Kirim Foto atau Video terenkripsi"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <VoiceRecorder
                  disabled={!sharedKey || sending}
                  onRecordingStateChange={(rec) => {
                    if (activeRoomId) {
                      socketRef.current?.emit("message:typing", {
                        roomId: activeRoomId,
                        isTyping: rec,
                        activity: "recording",
                      });
                    }
                  }}
                  onSendVoiceNote={(blob, mimeType, durationSec) =>
                    sendEncryptedMedia(blob, "audio", mimeType, "Voice Note", durationSec)
                  }
                />

                <input
                  type="text"
                  disabled={!sharedKey || sending}
                  value={textInput}
                  onChange={(e) => handleTypingChange(e.target.value)}
                  placeholder={
                    sharedKey
                      ? "Tulis pesan rahasia terenkripsi..."
                      : "Menunggu pertukaran kunci E2EE..."
                  }
                  className="flex-1 px-4 py-2.5 bg-slate-900 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:border-emerald-500 outline-none disabled:opacity-50"
                />

                <button
                  type="submit"
                  disabled={!sharedKey || sending || !textInput.trim()}
                  className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white transition"
                  title="Kirim pesan"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>
            </div>
          </>
        )}
      </main>

      {/* Modal Buat / Gabung Chat Rahasia Baru */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0f172a] border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Mulai Percakapan Rahasia
              </h3>
              <button
                type="button"
                onClick={() => setShowNewChat(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5">
              <div className="grid grid-cols-3 gap-1.5 bg-slate-900 p-1 rounded-xl mb-4 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setNewChatTab("email");
                    setModalError("");
                  }}
                  className={`py-2 rounded-lg font-medium flex items-center justify-center gap-1 transition ${
                    newChatTab === "email"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  Email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewChatTab("invite");
                    setModalError("");
                  }}
                  className={`py-2 rounded-lg font-medium flex items-center justify-center gap-1 transition ${
                    newChatTab === "invite"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Buat Kode
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewChatTab("join");
                    setModalError("");
                  }}
                  className={`py-2 rounded-lg font-medium flex items-center justify-center gap-1 transition ${
                    newChatTab === "join"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Gabung
                </button>
              </div>

              {modalError && (
                <div className="mb-4 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                  {modalError}
                </div>
              )}

              <form onSubmit={handleCreateOrJoinRoom} className="space-y-4">
                {newChatTab === "email" && (
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Email Lawan Bicara
                    </label>
                    <input
                      type="email"
                      required
                      value={peerEmailInput}
                      onChange={(e) => setPeerEmailInput(e.target.value)}
                      placeholder="teman@email.com"
                      className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                )}

                {newChatTab === "invite" && (
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Buat ruang rahasia baru dengan kode undangan acak 8 karakter.
                    Bagikan kode tersebut ke lawan bicara agar mereka bisa bergabung.
                  </p>
                )}

                {newChatTab === "join" && (
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Kode Undangan Rahasia
                    </label>
                    <input
                      type="text"
                      required
                      value={inviteCodeInput}
                      onChange={(e) =>
                        setInviteCodeInput(e.target.value.toUpperCase())
                      }
                      placeholder="Misal: A1B2C3D4"
                      className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm font-mono tracking-widest text-white uppercase outline-none focus:border-emerald-500"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={modalLoading}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition"
                >
                  {modalLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : newChatTab === "email" ? (
                    "Buka Ruang Chat"
                  ) : newChatTab === "invite" ? (
                    "Buat Ruang & Kode Undangan"
                  ) : (
                    "Gabung ke Ruang Rahasia"
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
