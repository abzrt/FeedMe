"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  AtSign,
  Check,
  CheckCheck,
  Coffee,
  Copy,
  EyeOff,
  Flame,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MessageSquarePlus,
  Paperclip,
  Search,
  Send,
  ShieldAlert,
  Timer,
  Users,
  X,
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

interface SearchUserResult {
  id: string;
  username: string;
  name: string;
}

const TTL_OPTIONS = [
  { label: "Permanen", value: 0 },
  { label: "15 detik", value: 15 },
  { label: "1 menit", value: 60 },
  { label: "5 menit", value: 300 },
  { label: "1 jam", value: 3600 },
];

// Pola wallpaper geometris hangat ala WhatsApp (SVG inline data URI)
const WHATSAPP_BROWN_WALLPAPER = `url("data:image/svg+xml,%3Csvg width='80' height='80' viewBox='0 0 80 80' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%23C68B59' stroke-opacity='0.07' stroke-width='1.2'%3E%3Cpath d='M15 20c5-6 14-6 19 0s5 14 0 19-14 5-19 0-5-13 0-19z'/%3E%3Cpath d='M52 14l10 6-4 11-11-3z'/%3E%3Ccircle cx='58' cy='58' r='9'/%3E%3Cpath d='M14 60h16M22 52v16'/%3E%3C/g%3E%3C/svg%3E")`;

function getInitials(name?: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function SecretChatApp({
  user,
  privateKey,
  onPanicExit,
  onLogout,
}: SecretChatAppProps) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [messages, setMessages] = useState<EncryptedMessage[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [sharedKey, setSharedKey] = useState<CryptoKey | null>(null);
  const [peerFingerprint, setPeerFingerprint] = useState<string>("");

  const [textInput, setTextInput] = useState("");
  const [sending, setSending] = useState(false);
  const [ttlSeconds, setTtlSeconds] = useState<number>(0);

  // Modal Chat Baru (cari @username, buat kode, gabung kode)
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatTab, setNewChatTab] = useState<"username" | "invite" | "join">(
    "username"
  );
  const [usernameQuery, setUsernameQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchUserResult[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [modalError, setModalError] = useState("");
  const [modalLoading, setModalLoading] = useState(false);

  // Privasi: Auto-Blur, PIN, & Copy Invite Code
  const [autoBlur, setAutoBlur] = useState(true);
  const [windowBlurred, setWindowBlurred] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());
  const [showPinModal, setShowPinModal] = useState(false);
  const [newPinInput, setNewPinInput] = useState("");
  const [pinSaving, setPinSaving] = useState(false);
  const [pinNotice, setPinNotice] = useState("");
  const [hasPin, setHasPin] = useState(Boolean(user.hasPin));

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastEscRef = useRef<number>(0);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) || null,
    [rooms, activeRoomId]
  );

  const peerUser = useMemo(() => {
    if (!activeRoom) return null;
    const other = activeRoom.members.find((m) => m.userId !== user.id);
    return other?.user || null;
  }, [activeRoom, user.id]);

  const filteredRooms = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase().replace(/^@+/, "");
    if (!q) return rooms;
    return rooms.filter((r) => {
      const peer = r.members.find((m) => m.userId !== user.id)?.user;
      return (
        peer?.name.toLowerCase().includes(q) ||
        peer?.username?.toLowerCase().includes(q) ||
        r.inviteCode.toLowerCase().includes(q)
      );
    });
  }, [rooms, sidebarSearch, user.id]);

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

  // Auto-Blur saat jendela tidak aktif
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

  useEffect(() => {
    const interval = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Pencarian live @username di modal Chat Baru
  useEffect(() => {
    if (!showNewChat || newChatTab !== "username") return;
    const cleaned = usernameQuery.trim().toLowerCase().replace(/^@+/, "");
    if (cleaned.length < 2) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const res = await fetch(
          `/api/users/search?q=${encodeURIComponent(cleaned)}`
        );
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.users || []);
        }
      } finally {
        setSearchingUsers(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [usernameQuery, showNewChat, newChatTab]);

  const loadRooms = useCallback(async () => {
    const res = await fetch("/api/rooms", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setRooms(data.rooms || []);
    }
  }, []);

  const loadMessages = useCallback(async (roomId: string) => {
    const res = await fetch(`/api/rooms/${roomId}/messages`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setMessages(data.messages || []);
    }
  }, []);

  useEffect(() => {
    loadRooms();
    const roomsTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadRooms();
      }
    }, 4000);
    return () => clearInterval(roomsTimer);
  }, [loadRooms]);

  // Saat activeRoom berubah: derive shared AES key & sinkronisasi pesan live setiap 1.8 detik
  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setDecryptedMap({});

    if (!activeRoom) {
      setSharedKey(null);
      setPeerFingerprint("");
      return;
    }

    setTtlSeconds(activeRoom.defaultTtl || 0);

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

      if (!cancelled) {
        await loadMessages(activeRoom!.id);
      }
    }

    initRoomCryptoAndMessages();

    const msgTimer = setInterval(() => {
      if (!cancelled && document.visibilityState === "visible") {
        loadMessages(activeRoom.id);
      }
    }, 1800);

    return () => {
      cancelled = true;
      clearInterval(msgTimer);
    };
  }, [activeRoom?.id, peerUser?.publicKey, privateKey, loadMessages]);

  // Dekripsi semua ciphertext pesan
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
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || !activeRoomId || !sharedKey || sending) return;

    setSending(true);
    try {
      const { ciphertext, iv } = await encryptText(sharedKey, trimmed);
      const res = await fetch(`/api/rooms/${activeRoomId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "text",
          ciphertext,
          iv,
          ttlSeconds,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setTextInput("");
        if (data.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === data.message.id)
              ? prev
              : [...prev, data.message]
          );
        }
        loadRooms();
      }
    } finally {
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

      const msgRes = await fetch(`/api/rooms/${activeRoomId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: mediaType,
          ciphertext,
          iv,
          mediaId: media.id,
          ttlSeconds,
        }),
      });
      if (msgRes.ok) {
        const data = await msgRes.json();
        if (data.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === data.message.id)
              ? prev
              : [...prev, data.message]
          );
        }
        loadRooms();
      }
    } finally {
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

  const connectRoom = async (payload: Record<string, string>) => {
    setModalError("");
    setModalLoading(true);
    try {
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

      setShowNewChat(false);
      setUsernameQuery("");
      setSearchResults([]);
      setInviteCodeInput("");
    } catch {
      setModalError("Gagal menghubungi server.");
    } finally {
      setModalLoading(false);
    }
  };

  const handleCreateOrJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newChatTab === "username") {
      await connectRoom({ mode: "username", peerUsername: usernameQuery.trim() });
    } else if (newChatTab === "invite") {
      await connectRoom({ mode: "invite" });
    } else {
      await connectRoom({ mode: "join", inviteCode: inviteCodeInput.trim() });
    }
  };

  const handleBurnChat = async () => {
    if (!activeRoomId) return;
    if (
      !confirm(
        "Hapus permanen semua pesan, foto, VN, dan video di ruang ini untuk kedua belah pihak?"
      )
    ) {
      return;
    }
    const res = await fetch(`/api/rooms/${activeRoomId}/burn`, {
      method: "POST",
    });
    if (res.ok) {
      setMessages([]);
      setDecryptedMap({});
    }
  };

  const handleTtlChange = async (newTtl: number) => {
    setTtlSeconds(newTtl);
    if (activeRoomId) {
      await fetch(`/api/rooms/${activeRoomId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultTtl: newTtl }),
      });
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPinInput.length !== 6) return;
    setPinSaving(true);
    setPinNotice("");
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: newPinInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPinNotice(data.error || "Gagal menyimpan PIN.");
      } else {
        setHasPin(true);
        setNewPinInput("");
        setPinNotice("PIN 6 digit berhasil disimpan! Login berikutnya bisa pakai PIN.");
        setTimeout(() => {
          setShowPinModal(false);
          setPinNotice("");
        }, 1200);
      }
    } finally {
      setPinSaving(false);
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
      className={`h-screen w-screen bg-[#140F0C] text-[#F6EDE6] flex overflow-hidden transition-all duration-200 ${
        windowBlurred ? "blur-xl select-none" : ""
      }`}
    >
      {/* SIDEBAR ALA WHATSAPP (Warm Dark Espresso) */}
      <aside
        className={`${
          activeRoom ? "hidden md:flex" : "flex"
        } w-full md:w-[360px] lg:w-[390px] bg-[#1D1612] border-r border-[#32251D] flex-col shrink-0`}
      >
        {/* Top Bar Profil (WhatsApp Header) */}
        <div className="h-16 px-4 bg-[#261D17] border-b border-[#32251D] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#C68B59] to-[#7A4B2A] flex items-center justify-center text-xs font-bold text-[#140F0C] shadow-inner shrink-0">
              {getInitials(user.name)}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#F6EDE6] truncate leading-tight">
                {user.name}
              </div>
              <div className="text-xs text-[#D4A373] truncate font-medium">
                @{user.username}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setModalError("");
                setShowNewChat(true);
              }}
              className="p-2 rounded-full text-[#D4A373] hover:bg-[#33261E] hover:text-[#F6EDE6] transition"
              title="Mulai chat rahasia baru via @username"
            >
              <MessageSquarePlus className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onPanicExit}
              className="p-2 rounded-full text-rose-300 hover:bg-rose-950/60 transition"
              title="Panic Exit — kembali instan ke FeedMe Berita (Esc 2x)"
            >
              <EyeOff className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="p-2 rounded-full text-[#B79F8E] hover:bg-[#33261E] hover:text-[#F6EDE6] transition"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Bar ala WhatsApp */}
        <div className="px-3 py-2.5 bg-[#1D1612] border-b border-[#2A201A]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8A7263] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Cari percakapan atau @username"
              className="w-full pl-10 pr-4 py-2 bg-[#261D17] border border-transparent focus:border-[#C68B59]/50 rounded-xl text-xs text-[#F6EDE6] placeholder-[#8A7263] outline-none transition"
            />
          </div>
        </div>

        {/* Daftar Percakapan */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#281E18]">
          {filteredRooms.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-14 px-6">
              <div className="w-14 h-14 rounded-full bg-[#261D17] border border-[#3B2C23] flex items-center justify-center mb-3">
                <Coffee className="w-6 h-6 text-[#C68B59]" />
              </div>
              <p className="text-sm font-medium text-[#E8D8CC]">
                Belum ada percakapan
              </p>
              <p className="text-xs text-[#8A7263] mt-1 leading-relaxed">
                Ketuk tombol chat di kanan atas untuk mencari teman lewat{" "}
                <span className="text-[#D4A373]">@username</span>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setModalError("");
                  setShowNewChat(true);
                }}
                className="mt-4 px-4 py-2 rounded-full bg-gradient-to-r from-[#C68B59] to-[#A66E3E] text-[#140F0C] text-xs font-semibold shadow-md hover:brightness-110 transition"
              >
                Cari @username
              </button>
            </div>
          ) : (
            filteredRooms.map((room) => {
              const peer = room.members.find((m) => m.userId !== user.id)?.user;
              const isSelected = room.id === activeRoomId;
              const lastMsg = room.messages?.[0];
              const lastTime = lastMsg
                ? new Date(lastMsg.createdAt).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "";

              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setActiveRoomId(room.id)}
                  className={`w-full text-left px-4 py-3.5 transition flex items-center gap-3.5 ${
                    isSelected
                      ? "bg-[#33261E]"
                      : "hover:bg-[#261D17]"
                  }`}
                >
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#8B5E3C] to-[#4A2E1B] border border-[#C68B59]/30 flex items-center justify-center text-sm font-semibold text-[#F6EDE6] shrink-0">
                    {peer ? getInitials(peer.name) : "#"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F6EDE6] truncate">
                        {peer ? peer.name : `Ruang ${room.inviteCode}`}
                      </span>
                      {lastTime && (
                        <span className="text-[11px] text-[#9E8777] shrink-0">
                          {lastTime}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-xs text-[#B79F8E] truncate">
                        {peer?.username
                          ? `@${peer.username}`
                          : "Menunggu lawan bicara..."}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {room.defaultTtl > 0 && (
                          <Timer className="w-3.5 h-3.5 text-[#E2B07E]" />
                        )}
                        <Lock className="w-3 h-3 text-[#C68B59]" />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Privasi, Atur PIN & Versi Build */}
        <div className="px-4 py-2.5 bg-[#19120E] border-t border-[#2E221B] flex items-center justify-between text-[11px] text-[#8A7263]">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 cursor-pointer select-none hover:text-[#D8C5B6] transition">
              <input
                type="checkbox"
                checked={autoBlur}
                onChange={(e) => setAutoBlur(e.target.checked)}
                className="accent-[#C68B59] rounded"
              />
              <span>Auto-Blur</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setPinNotice("");
                setNewPinInput("");
                setShowPinModal(true);
              }}
              className="inline-flex items-center gap-1 text-[#D4A373] hover:text-[#F6EDE6] transition font-medium"
              title="Atur atau ganti PIN login 6 digit"
            >
              <KeyRound className="w-3 h-3" />
              <span>{hasPin ? "Ganti PIN" : "Atur PIN"}</span>
            </button>
          </div>
          <span className="font-mono text-[#7B6558]">v1.2.2 • #6</span>
        </div>
      </aside>

      {/* AREA CHAT UTAMA ALA WHATSAPP (Warm Brown Wallpaper) */}
      <main
        className={`${
          activeRoom ? "flex" : "hidden md:flex"
        } flex-1 flex-col min-w-0 bg-[#17110D] relative`}
        style={{ backgroundImage: WHATSAPP_BROWN_WALLPAPER }}
      >
        {!activeRoom ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#3A291E] to-[#231913] border border-[#C68B59]/30 flex items-center justify-center shadow-xl mb-5">
              <Coffee className="w-10 h-10 text-[#D4A373]" />
            </div>
            <h2 className="text-xl font-semibold text-[#F6EDE6] tracking-tight">
              FeedMe Secret Messenger
            </h2>
            <p className="text-xs text-[#B79F8E] max-w-md mt-2.5 leading-relaxed">
              Pilih percakapan di sebelah kiri atau cari teman menggunakan{" "}
              <span className="text-[#E2B07E] font-medium">@username</span>. Semua
              pesan, foto, voice note, dan video terenkripsi end-to-end.
            </p>
            <div className="mt-6 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#241B15]/90 border border-[#3B2C23] text-[11px] text-[#B79F8E]">
              <Lock className="w-3 h-3 text-[#C68B59]" />
              <span>Tekan Esc 2x untuk Panic Exit ke FeedMe Berita</span>
            </div>
          </div>
        ) : (
          <>
            {/* Header Chat WhatsApp Style */}
            <header className="h-16 px-3 sm:px-5 bg-[#261D17] border-b border-[#34271F] flex items-center justify-between gap-3 shrink-0 shadow-sm">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveRoomId(null)}
                  className="md:hidden p-1.5 rounded-full text-[#D4A373] hover:bg-[#33261E] transition"
                  aria-label="Kembali"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#8B5E3C] to-[#4A2E1B] border border-[#C68B59]/35 flex items-center justify-center text-xs font-bold text-[#F6EDE6] shrink-0">
                  {peerUser ? getInitials(peerUser.name) : "#"}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[#F6EDE6] truncate">
                      {peerUser
                        ? peerUser.name
                        : `Ruang Undangan • ${activeRoom.inviteCode}`}
                    </h2>
                    {sharedKey ? (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#C68B59]/15 text-[#E2B07E] border border-[#C68B59]/35"
                        title={`E2EE Key Fingerprint: ${peerFingerprint}`}
                      >
                        <Lock className="w-2.5 h-2.5" />
                        E2EE
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-900/40 text-amber-200 border border-amber-700/40">
                        <ShieldAlert className="w-2.5 h-2.5" />
                        Menunggu
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#B79F8E] truncate mt-0.5">
                    {peerUser?.username
                      ? `@${peerUser.username}`
                      : "Bagikan kode undangan agar lawan bicara bergabung"}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {!peerUser && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeRoom.inviteCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-[#33261E] hover:bg-[#3F2F25] text-xs text-[#F6EDE6] flex items-center gap-1.5 transition"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5 text-[#E2B07E]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#C68B59]" />
                    )}
                    <span className="font-mono">{activeRoom.inviteCode}</span>
                  </button>
                )}

                {/* Selector Timer Self-Destruct */}
                <div className="flex items-center gap-1 bg-[#1D1612] border border-[#3B2C23] rounded-xl px-2 py-1.5">
                  <Timer className="w-3.5 h-3.5 text-[#E2B07E]" />
                  <select
                    value={ttlSeconds}
                    onChange={(e) => handleTtlChange(Number(e.target.value))}
                    className="bg-transparent text-xs text-[#F6EDE6] outline-none cursor-pointer"
                    title="Timer pesan menghilang otomatis"
                  >
                    {TTL_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        className="bg-[#1D1612] text-[#F6EDE6]"
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Burn Chat */}
                <button
                  type="button"
                  onClick={handleBurnChat}
                  className="p-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-800/40 text-rose-300 transition"
                  title="Burn Chat: hapus permanen semua pesan & media"
                >
                  <Flame className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Daftar Pesan dengan Gelembung WhatsApp Brown */}
            <div className="flex-1 overflow-y-auto px-3 sm:px-8 py-4 space-y-2.5">
              {/* Banner Enkripsi ala WhatsApp */}
              <div className="flex justify-center mb-3">
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#241B15]/95 border border-[#3B2C23] text-[11px] text-[#D4A373] shadow-xs text-center">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>
                    Pesan, foto, voice note, dan video terenkripsi end-to-end.
                  </span>
                </div>
              </div>

              {!sharedKey ? (
                <div className="max-w-sm mx-auto my-10 p-5 rounded-3xl bg-[#241B15]/95 border border-[#3B2C23] text-center shadow-lg">
                  <KeyRound className="w-7 h-7 text-[#E2B07E] mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-[#F6EDE6]">
                    Menunggu Pertukaran Kunci E2EE
                  </p>
                  <p className="text-xs text-[#B79F8E] mt-1.5 leading-relaxed">
                    {!peerUser
                      ? `Bagikan kode undangan "${activeRoom.inviteCode}" ke lawan bicara.`
                      : "Lawan bicara belum mengaktifkan kunci perangkat. Minta mereka membuka FeedMe sekali."}
                  </p>
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-10 text-xs text-[#9E8777]">
                  Mulai percakapan rahasia pertama Anda di sini.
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
                        className={`relative max-w-[82%] sm:max-w-[68%] px-3.5 py-2 shadow-md ${
                          isMine
                            ? "bg-gradient-to-br from-[#6B442A] to-[#52331F] border border-[#8B5E3C]/45 text-[#FFF8F2] rounded-2xl rounded-tr-xs"
                            : "bg-[#29201A] border border-[#3D2E25] text-[#F6EDE6] rounded-2xl rounded-tl-xs"
                        }`}
                      >
                        {msg.media && msg.type !== "text" && (
                          <div className="mb-1.5">
                            <MediaMessage
                              type={msg.type}
                              media={msg.media}
                              sharedKey={sharedKey}
                            />
                          </div>
                        )}

                        {msg.type === "text" && (
                          <p className="text-[14px] whitespace-pre-wrap break-words leading-relaxed">
                            {plainText}
                          </p>
                        )}

                        <div className="flex items-center justify-end gap-1.5 mt-1 text-[10px] text-[#D8C2B2]/80">
                          {msg.expiresAt && (
                            <span className="inline-flex items-center gap-0.5 text-[#F2C185] font-mono">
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
                          {isMine && (
                            <CheckCheck className="w-3.5 h-3.5 text-[#E2B07E]" />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer Bar ala WhatsApp */}
            <div className="px-3 sm:px-5 py-3 bg-[#221A15] border-t border-[#32251D]">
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

                <div className="flex-1 flex items-center gap-1.5 bg-[#2D221C] border border-[#3E2F26] focus-within:border-[#C68B59]/60 rounded-full px-2.5 py-1.5 transition">
                  <button
                    type="button"
                    disabled={!sharedKey || sending}
                    onClick={() => fileInputRef.current?.click()}
                    className="p-2 rounded-full text-[#C68B59] hover:bg-[#3A2C24] disabled:opacity-40 transition"
                    title="Kirim Foto atau Video terenkripsi"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <input
                    type="text"
                    disabled={!sharedKey || sending}
                    value={textInput}
                    onChange={(e) => handleTypingChange(e.target.value)}
                    placeholder={
                      sharedKey
                        ? "Ketik pesan rahasia..."
                        : "Menunggu pertukaran kunci E2EE..."
                    }
                    className="flex-1 bg-transparent px-1.5 py-1.5 text-sm text-[#F6EDE6] placeholder-[#8A7263] outline-none disabled:opacity-50"
                  />
                </div>

                {textInput.trim().length > 0 ? (
                  <button
                    type="submit"
                    disabled={!sharedKey || sending}
                    className="w-11 h-11 rounded-full bg-gradient-to-br from-[#C68B59] to-[#9E6538] hover:from-[#D49A68] hover:to-[#B57B48] disabled:opacity-40 text-[#140F0C] flex items-center justify-center shadow-md transition shrink-0"
                    title="Kirim pesan"
                  >
                    {sending ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Send className="w-5 h-5" />
                    )}
                  </button>
                ) : (
                  <VoiceRecorder
                    disabled={!sharedKey || sending}
                    onSendVoiceNote={(blob, mimeType, durationSec) =>
                      sendEncryptedMedia(
                        blob,
                        "audio",
                        mimeType,
                        "Voice Note",
                        durationSec
                      )
                    }
                  />
                )}
              </form>
            </div>
          </>
        )}
      </main>

      {/* MODAL CARI @USERNAME / CHAT BARU */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 bg-[#0D0907]/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#1D1612] border border-[#3B2C23] rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#261D17] border-b border-[#3B2C23] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F6EDE6]">
                Mulai Chat Rahasia
              </h3>
              <button
                type="button"
                onClick={() => setShowNewChat(false)}
                className="p-1.5 rounded-full text-[#B79F8E] hover:text-[#F6EDE6] hover:bg-[#33261E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5">
              <div className="grid grid-cols-3 gap-1.5 bg-[#140F0C] p-1 rounded-2xl mb-4 text-xs border border-[#2E221B]">
                <button
                  type="button"
                  onClick={() => {
                    setNewChatTab("username");
                    setModalError("");
                  }}
                  className={`py-2 rounded-xl font-medium flex items-center justify-center gap-1 transition ${
                    newChatTab === "username"
                      ? "bg-[#C68B59] text-[#140F0C]"
                      : "text-[#B79F8E] hover:text-[#F6EDE6]"
                  }`}
                >
                  <AtSign className="w-3.5 h-3.5" />
                  Username
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewChatTab("invite");
                    setModalError("");
                  }}
                  className={`py-2 rounded-xl font-medium flex items-center justify-center gap-1 transition ${
                    newChatTab === "invite"
                      ? "bg-[#C68B59] text-[#140F0C]"
                      : "text-[#B79F8E] hover:text-[#F6EDE6]"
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
                  className={`py-2 rounded-xl font-medium flex items-center justify-center gap-1 transition ${
                    newChatTab === "join"
                      ? "bg-[#C68B59] text-[#140F0C]"
                      : "text-[#B79F8E] hover:text-[#F6EDE6]"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Gabung
                </button>
              </div>

              {modalError && (
                <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-rose-950/60 border border-rose-700/50 text-rose-200 text-xs">
                  {modalError}
                </div>
              )}

              <form onSubmit={handleCreateOrJoinRoom} className="space-y-4">
                {newChatTab === "username" && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs text-[#D8C5B6] mb-1.5">
                        Cari berdasarkan @username
                      </label>
                      <div className="relative">
                        <AtSign className="w-4 h-4 text-[#C68B59] absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={usernameQuery}
                          onChange={(e) =>
                            setUsernameQuery(
                              e.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9._@]/g, "")
                            )
                          }
                          placeholder="ketik username teman..."
                          className="w-full pl-10 pr-4 py-2.5 bg-[#140F0C] border border-[#3B2C23] rounded-2xl text-sm text-[#F6EDE6] placeholder-[#7B6558] outline-none focus:border-[#C68B59]"
                          autoFocus
                        />
                      </div>
                    </div>

                    {/* Hasil Autocomplete Pencarian Username */}
                    {searchingUsers && (
                      <div className="flex items-center gap-2 text-xs text-[#B79F8E] px-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C68B59]" />
                        <span>Mencari pengguna...</span>
                      </div>
                    )}

                    {!searchingUsers && searchResults.length > 0 && (
                      <div className="max-h-44 overflow-y-auto rounded-2xl border border-[#34271F] bg-[#140F0C] divide-y divide-[#261D17]">
                        {searchResults.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() =>
                              connectRoom({
                                mode: "username",
                                peerUsername: u.username,
                              })
                            }
                            className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-[#261D17] text-left transition"
                          >
                            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#8B5E3C] to-[#4A2E1B] flex items-center justify-center text-xs font-semibold text-[#F6EDE6]">
                              {getInitials(u.name)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[#F6EDE6] truncate">
                                {u.name}
                              </div>
                              <div className="text-xs text-[#D4A373] truncate">
                                @{u.username}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {newChatTab === "invite" && (
                  <p className="text-xs text-[#B79F8E] leading-relaxed">
                    Buat ruang rahasia baru dengan kode undangan 8 karakter.
                    Bagikan kode tersebut ke lawan bicara agar mereka bisa langsung
                    bergabung.
                  </p>
                )}

                {newChatTab === "join" && (
                  <div>
                    <label className="block text-xs text-[#D8C5B6] mb-1.5">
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
                      className="w-full px-4 py-2.5 bg-[#140F0C] border border-[#3B2C23] rounded-2xl text-sm font-mono tracking-widest text-[#F6EDE6] uppercase outline-none focus:border-[#C68B59]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={modalLoading}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#C68B59] to-[#A66E3E] hover:from-[#D49A68] hover:to-[#B57B48] disabled:opacity-50 text-[#140F0C] text-sm font-semibold flex items-center justify-center gap-2 shadow-md transition"
                >
                  {modalLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : newChatTab === "username" ? (
                    "Mulai Chat dengan @username"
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
      {/* MODAL ATUR / GANTI PIN 6 DIGIT */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 bg-[#0D0907]/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#1D1612] border border-[#3B2C23] rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#261D17] border-b border-[#3B2C23] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F6EDE6]">
                {hasPin ? "Ganti PIN Login" : "Atur PIN Login Cepat"}
              </h3>
              <button
                type="button"
                onClick={() => setShowPinModal(false)}
                className="p-1.5 rounded-full text-[#B79F8E] hover:text-[#F6EDE6] hover:bg-[#33261E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePin} className="p-5 space-y-4">
              <p className="text-xs text-[#B79F8E] leading-relaxed">
                Dengan PIN 6 digit, Anda bisa masuk kembali menggunakan{" "}
                <span className="text-[#E2B07E]">@{user.username}</span> + PIN
                tanpa perlu meminta OTP email setiap kali login.
              </p>
              {pinNotice && (
                <div className="px-3 py-2 rounded-xl bg-[#2F231B] border border-[#C68B59]/40 text-xs text-[#E2B07E]">
                  {pinNotice}
                </div>
              )}
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={newPinInput}
                onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ""))}
                placeholder="••••••"
                className="w-full px-4 py-3 bg-[#140F0C] border border-[#3B2C23] focus:border-[#C68B59] rounded-2xl text-center font-mono text-lg tracking-[0.5em] text-[#F6EDE6] placeholder-[#5C4A3F] outline-none"
                autoFocus
              />
              <button
                type="submit"
                disabled={pinSaving || newPinInput.length !== 6}
                className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-[#C68B59] to-[#A66E3E] hover:from-[#D49A68] hover:to-[#B57B48] disabled:opacity-50 text-[#140F0C] text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                {pinSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <span>Simpan PIN 6 Digit</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
