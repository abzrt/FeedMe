"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  ArrowLeft,
  AtSign,
  Camera,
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
  Palette,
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
import { CHAT_THEMES, makeWallpaper, type ThemeId } from "@/lib/themes";
import { getRealtimeClient } from "@/lib/realtime";
import type { ChatRoom, ChatUser, EncryptedMessage } from "@/types/chat";
import VoiceRecorder from "./VoiceRecorder";
import MediaMessage from "./MediaMessage";
import CameraCaptureModal from "./CameraCaptureModal";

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

const THEME_STORAGE_KEY = "feedme_theme_v1";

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
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    if (typeof window === "undefined") return "brown";
    const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
    return saved && saved in CHAT_THEMES ? saved : "brown";
  });
  const theme = CHAT_THEMES[themeId];
  const wallpaper = useMemo(() => makeWallpaper(theme.wallpaperStroke), [theme.wallpaperStroke]);

  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [messages, setMessages] = useState<EncryptedMessage[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [sharedKey, setSharedKey] = useState<CryptoKey | null>(null);
  const [peerFingerprint, setPeerFingerprint] = useState<string>("");

  const [textInput, setTextInput] = useState("");
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [ttlSeconds, setTtlSeconds] = useState<number>(0);
  const [peerTyping, setPeerTyping] = useState<null | "typing" | "recording">(null);

  // Modals
  const [showNewChat, setShowNewChat] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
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
  const channelRef = useRef<RealtimeChannel | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const handleSelectTheme = (id: ThemeId) => {
    setThemeId(id);
    if (typeof window !== "undefined") {
      localStorage.setItem(THEME_STORAGE_KEY, id);
    }
    setShowThemePicker(false);
  };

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
      const serverMsgs: EncryptedMessage[] = data.messages || [];
      setMessages((prev) => {
        // Pertahankan pesan optimistik yang masih dalam proses kirim
        const pendingOptimistic = prev.filter((m) => m.id.startsWith("opt-"));
        return [...serverMsgs, ...pendingOptimistic];
      });
    }
  }, []);

  useEffect(() => {
    loadRooms();
    const roomsTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadRooms();
      }
    }, 6000);
    return () => clearInterval(roomsTimer);
  }, [loadRooms]);

  // Saat activeRoom berubah: derive shared AES key + subscribe Supabase Realtime Broadcast (<100ms!)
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

    // Supabase Realtime Broadcast untuk pengiriman pesan & status mengetik instan (<100ms)
    const rt = getRealtimeClient();
    let channel: RealtimeChannel | null = null;
    if (rt) {
      channel = rt.channel(`feedme-room-${activeRoom.id}`, {
        config: { broadcast: { self: false } },
      });

      channel
        .on("broadcast", { event: "new_message" }, ({ payload }) => {
          const incoming = payload as EncryptedMessage | undefined;
          if (!incoming?.id || incoming.roomId !== activeRoom.id) return;
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
          );
          loadRooms();
        })
        .on("broadcast", { event: "room_burned" }, () => {
          setMessages([]);
          setDecryptedMap({});
        })
        .on("broadcast", { event: "typing" }, ({ payload }) => {
          if (payload?.userId && payload.userId !== user.id) {
            setPeerTyping(payload.isTyping ? payload.activity || "typing" : null);
          }
        })
        .subscribe();

      channelRef.current = channel;
    }

    // Fallback sync ringan setiap 5 detik (untuk pesan expired / reconnect)
    const msgTimer = setInterval(() => {
      if (!cancelled && document.visibilityState === "visible") {
        loadMessages(activeRoom.id);
      }
    }, 5000);

    return () => {
      cancelled = true;
      clearInterval(msgTimer);
      if (channel && rt) {
        rt.removeChannel(channel);
      }
      channelRef.current = null;
    };
  }, [activeRoom?.id, peerUser?.publicKey, privateKey, loadMessages, loadRooms, user.id]);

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
    if (!channelRef.current) return;
    channelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: { userId: user.id, isTyping: val.length > 0, activity: "typing" },
    });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      channelRef.current?.send({
        type: "broadcast",
        event: "typing",
        payload: { userId: user.id, isTyping: false, activity: "typing" },
      });
    }, 1500);
  };

  // Kirim teks dengan Optimistic UI (0ms tampil langsung di pengirim + <100ms broadcast ke penerima)
  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || !activeRoomId || !sharedKey) return;

    const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const optimisticMsg: EncryptedMessage = {
      id: tempId,
      roomId: activeRoomId,
      senderId: user.id,
      type: "text",
      ciphertext: "",
      iv: "",
      mediaId: null,
      ttlSeconds,
      expiresAt:
        ttlSeconds > 0
          ? new Date(Date.now() + ttlSeconds * 1000).toISOString()
          : null,
      createdAt: nowIso,
      sender: { id: user.id, name: user.name, username: user.username },
      media: null,
    };

    // 1. Tampilkan 0ms di layar pengirim & kosongkan input langsung
    setTextInput("");
    setDecryptedMap((prev) => ({ ...prev, [tempId]: trimmed }));
    setMessages((prev) => [...prev, optimisticMsg]);
    channelRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: { userId: user.id, isTyping: false, activity: "typing" },
    });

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
        const confirmed: EncryptedMessage | undefined = data.message;
        if (confirmed) {
          setDecryptedMap((prev) => ({ ...prev, [confirmed.id]: trimmed }));
          setMessages((prev) =>
            prev.map((m) => (m.id === tempId ? confirmed : m))
          );
          // 2. Broadcast instan via Supabase Realtime ke lawan bicara (<100ms)
          channelRef.current?.send({
            type: "broadcast",
            event: "new_message",
            payload: confirmed,
          });
        }
        loadRooms();
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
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
    setUploadingMedia(true);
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
        setUploadingMedia(false);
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
        const confirmed: EncryptedMessage | undefined = data.message;
        if (confirmed) {
          setMessages((prev) =>
            prev.some((m) => m.id === confirmed.id)
              ? prev
              : [...prev, confirmed]
          );
          channelRef.current?.send({
            type: "broadcast",
            event: "new_message",
            payload: confirmed,
          });
        }
        loadRooms();
      }
    } finally {
      setUploadingMedia(false);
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
      channelRef.current?.send({
        type: "broadcast",
        event: "room_burned",
        payload: { roomId: activeRoomId },
      });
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
      style={{ backgroundColor: theme.bg, color: theme.text }}
      className={`h-screen w-screen flex overflow-hidden transition-colors duration-200 ${
        windowBlurred ? "blur-xl select-none" : ""
      }`}
    >
      {/* SIDEBAR ALA WHATSAPP */}
      <aside
        style={{
          backgroundColor: theme.sidebar,
          borderColor: theme.border,
        }}
        className={`${
          activeRoom ? "hidden md:flex" : "flex"
        } w-full md:w-[360px] lg:w-[390px] border-r flex-col shrink-0`}
      >
        {/* Top Bar Profil */}
        <div
          style={{
            backgroundColor: theme.header,
            borderColor: theme.border,
          }}
          className="h-16 px-4 border-b flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              style={{
                background: `linear-gradient(135deg, ${theme.accent}, ${theme.accentDark})`,
                color: theme.accentText,
              }}
              className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shadow-inner shrink-0"
            >
              {getInitials(user.name)}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate leading-tight">
                {user.name}
              </div>
              <div
                style={{ color: theme.accent }}
                className="text-xs truncate font-medium"
              >
                @{user.username}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowThemePicker((v) => !v)}
              style={{ color: theme.accent }}
              className="p-2 rounded-full hover:bg-white/10 transition"
              title="Pilih Tema Warna"
            >
              <Palette className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setModalError("");
                setShowNewChat(true);
              }}
              style={{ color: theme.accent }}
              className="p-2 rounded-full hover:bg-white/10 transition"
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
              style={{ color: theme.muted }}
              className="p-2 rounded-full hover:bg-white/10 transition"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Picker Tema Cepat */}
        {showThemePicker && (
          <div
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
            }}
            className="px-3.5 py-3 border-b space-y-2"
          >
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: theme.muted }} className="font-medium">
                Pilih Tema FeedMe
              </span>
              <button
                type="button"
                onClick={() => setShowThemePicker(false)}
                style={{ color: theme.subtle }}
                className="hover:opacity-80"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {Object.values(CHAT_THEMES).map((t) => {
                const selected = t.id === themeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTheme(t.id)}
                    style={{
                      backgroundColor: t.header,
                      borderColor: selected ? t.accent : t.border,
                      color: t.text,
                    }}
                    className="px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition hover:brightness-110"
                  >
                    <span
                      style={{ backgroundColor: t.swatch }}
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                    />
                    <span className="truncate">{t.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Search Bar ala WhatsApp */}
        <div
          style={{ borderColor: theme.border }}
          className="px-3 py-2.5 border-b"
        >
          <div className="relative">
            <Search
              style={{ color: theme.subtle }}
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
            />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Cari percakapan atau @username"
              style={{
                backgroundColor: theme.header,
                color: theme.text,
              }}
              className="w-full pl-10 pr-4 py-2 rounded-xl text-xs placeholder:opacity-60 outline-none transition"
            />
          </div>
        </div>

        {/* Daftar Percakapan */}
        <div className="flex-1 overflow-y-auto">
          {filteredRooms.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-14 px-6">
              <div
                style={{
                  backgroundColor: theme.header,
                  borderColor: theme.border,
                }}
                className="w-14 h-14 rounded-full border flex items-center justify-center mb-3"
              >
                <Coffee style={{ color: theme.accent }} className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium">Belum ada percakapan</p>
              <p
                style={{ color: theme.subtle }}
                className="text-xs mt-1 leading-relaxed"
              >
                Ketuk tombol chat di kanan atas untuk mencari teman lewat{" "}
                <span style={{ color: theme.accent }}>@username</span>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setModalError("");
                  setShowNewChat(true);
                }}
                style={{
                  background: `linear-gradient(135deg, ${theme.accent}, ${theme.accentDark})`,
                  color: theme.accentText,
                }}
                className="mt-4 px-4 py-2 rounded-full text-xs font-semibold shadow-md hover:brightness-110 transition"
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
                  style={{
                    backgroundColor: isSelected ? theme.hover : "transparent",
                    borderColor: theme.border,
                  }}
                  className="w-full text-left px-4 py-3.5 border-b transition flex items-center gap-3.5 hover:bg-white/5"
                >
                  <div
                    style={{
                      background: `linear-gradient(135deg, ${theme.bubbleOutFrom}, ${theme.bubbleOutTo})`,
                      borderColor: theme.bubbleOutBorder,
                    }}
                    className="w-12 h-12 rounded-full border flex items-center justify-center text-sm font-semibold text-white shrink-0"
                  >
                    {peer ? getInitials(peer.name) : "#"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold truncate">
                        {peer ? peer.name : `Ruang ${room.inviteCode}`}
                      </span>
                      {lastTime && (
                        <span
                          style={{ color: theme.subtle }}
                          className="text-[11px] shrink-0"
                        >
                          {lastTime}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span
                        style={{ color: theme.muted }}
                        className="text-xs truncate"
                      >
                        {peer?.username
                          ? `@${peer.username}`
                          : "Menunggu lawan bicara..."}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {room.defaultTtl > 0 && (
                          <Timer
                            style={{ color: theme.accent }}
                            className="w-3.5 h-3.5"
                          />
                        )}
                        <Lock
                          style={{ color: theme.accent }}
                          className="w-3 h-3"
                        />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Privasi, Atur PIN & Versi */}
        <div
          style={{
            backgroundColor: theme.bg,
            borderColor: theme.border,
            color: theme.subtle,
          }}
          className="px-4 py-2.5 border-t flex items-center justify-between text-[11px]"
        >
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoBlur}
                onChange={(e) => setAutoBlur(e.target.checked)}
                style={{ accentColor: theme.accent }}
                className="rounded"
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
              style={{ color: theme.accent }}
              className="inline-flex items-center gap-1 hover:brightness-125 transition font-medium"
              title="Atur atau ganti PIN login 6 digit"
            >
              <KeyRound className="w-3 h-3" />
              <span>{hasPin ? "Ganti PIN" : "Atur PIN"}</span>
            </button>
          </div>
          <span className="font-mono opacity-80">FeedMe • Live</span>
        </div>
      </aside>

      {/* AREA CHAT UTAMA ALA WHATSAPP */}
      <main
        style={{
          backgroundColor: theme.wallpaperBg,
          backgroundImage: wallpaper,
        }}
        className={`${
          activeRoom ? "flex" : "hidden md:flex"
        } flex-1 flex-col min-w-0 relative`}
      >
        {!activeRoom ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div
              style={{
                backgroundColor: theme.header,
                borderColor: theme.border,
              }}
              className="w-20 h-20 rounded-3xl border flex items-center justify-center shadow-xl mb-5"
            >
              <Coffee style={{ color: theme.accent }} className="w-10 h-10" />
            </div>
            <h2 className="text-xl font-semibold tracking-tight">
              FeedMe Secret Messenger
            </h2>
            <p
              style={{ color: theme.muted }}
              className="text-xs max-w-md mt-2.5 leading-relaxed"
            >
              Pilih percakapan di sebelah kiri atau cari teman menggunakan{" "}
              <span style={{ color: theme.accent }} className="font-medium">
                @username
              </span>
              . Pesan, foto langsung, voice note, dan video terenkripsi end-to-end.
            </p>
            <div
              style={{
                backgroundColor: theme.header,
                borderColor: theme.border,
                color: theme.muted,
              }}
              className="mt-6 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px]"
            >
              <Lock style={{ color: theme.accent }} className="w-3 h-3" />
              <span>Tekan Esc 2x untuk Panic Exit ke FeedMe Berita</span>
            </div>
          </div>
        ) : (
          <>
            {/* Header Chat WhatsApp Style */}
            <header
              style={{
                backgroundColor: theme.header,
                borderColor: theme.border,
              }}
              className="h-16 px-3 sm:px-5 border-b flex items-center justify-between gap-3 shrink-0 shadow-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveRoomId(null)}
                  style={{ color: theme.accent }}
                  className="md:hidden p-1.5 rounded-full hover:bg-white/10 transition"
                  aria-label="Kembali"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div
                  style={{
                    background: `linear-gradient(135deg, ${theme.bubbleOutFrom}, ${theme.bubbleOutTo})`,
                    borderColor: theme.bubbleOutBorder,
                  }}
                  className="w-10 h-10 rounded-full border flex items-center justify-center text-xs font-bold text-white shrink-0"
                >
                  {peerUser ? getInitials(peerUser.name) : "#"}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold truncate">
                      {peerUser
                        ? peerUser.name
                        : `Ruang Undangan • ${activeRoom.inviteCode}`}
                    </h2>
                    {sharedKey ? (
                      <span
                        style={{
                          color: theme.accent,
                          borderColor: theme.bubbleOutBorder,
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/5 border"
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
                  <div
                    style={{
                      color: peerTyping ? theme.accent : theme.muted,
                    }}
                    className="text-[11px] truncate mt-0.5"
                  >
                    {peerTyping === "recording"
                      ? "sedang merekam voice note..."
                      : peerTyping === "typing"
                        ? "sedang mengetik..."
                        : peerUser?.username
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
                    style={{ backgroundColor: theme.surface }}
                    className="px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition hover:brightness-110"
                  >
                    {copiedCode ? (
                      <Check style={{ color: theme.accent }} className="w-3.5 h-3.5" />
                    ) : (
                      <Copy style={{ color: theme.accent }} className="w-3.5 h-3.5" />
                    )}
                    <span className="font-mono">{activeRoom.inviteCode}</span>
                  </button>
                )}

                {/* Selector Timer Self-Destruct */}
                <div
                  style={{
                    backgroundColor: theme.sidebar,
                    borderColor: theme.border,
                  }}
                  className="flex items-center gap-1 border rounded-xl px-2 py-1.5"
                >
                  <Timer style={{ color: theme.accent }} className="w-3.5 h-3.5" />
                  <select
                    value={ttlSeconds}
                    onChange={(e) => handleTtlChange(Number(e.target.value))}
                    className="bg-transparent text-xs outline-none cursor-pointer"
                    title="Timer pesan menghilang otomatis"
                  >
                    {TTL_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        style={{ backgroundColor: theme.sidebar, color: theme.text }}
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

            {/* Daftar Pesan */}
            <div className="flex-1 overflow-y-auto px-3 sm:px-8 py-4 space-y-2.5">
              <div className="flex justify-center mb-3">
                <div
                  style={{
                    backgroundColor: theme.header,
                    borderColor: theme.border,
                    color: theme.accent,
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-[11px] shadow-xs text-center"
                >
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>
                    Pesan, foto, voice note, dan video terenkripsi end-to-end.
                  </span>
                </div>
              </div>

              {!sharedKey ? (
                <div
                  style={{
                    backgroundColor: theme.header,
                    borderColor: theme.border,
                  }}
                  className="max-w-sm mx-auto my-10 p-5 rounded-3xl border text-center shadow-lg"
                >
                  <KeyRound
                    style={{ color: theme.accent }}
                    className="w-7 h-7 mx-auto mb-2.5"
                  />
                  <p className="text-sm font-semibold">
                    Menunggu Pertukaran Kunci E2EE
                  </p>
                  <p
                    style={{ color: theme.muted }}
                    className="text-xs mt-1.5 leading-relaxed"
                  >
                    {!peerUser
                      ? `Bagikan kode undangan "${activeRoom.inviteCode}" ke lawan bicara.`
                      : "Lawan bicara belum mengaktifkan kunci perangkat. Minta mereka membuka FeedMe sekali."}
                  </p>
                </div>
              ) : messages.length === 0 ? (
                <div
                  style={{ color: theme.subtle }}
                  className="text-center py-10 text-xs"
                >
                  Mulai percakapan rahasia pertama Anda di sini.
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderId === user.id;
                  const isOptimistic = msg.id.startsWith("opt-");
                  const plainText = decryptedMap[msg.id] ?? "Mendekripsi...";

                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        style={
                          isMine
                            ? {
                                background: `linear-gradient(135deg, ${theme.bubbleOutFrom}, ${theme.bubbleOutTo})`,
                                borderColor: theme.bubbleOutBorder,
                                color: "#FFFFFF",
                              }
                            : {
                                backgroundColor: theme.bubbleIn,
                                borderColor: theme.bubbleInBorder,
                                color: theme.text,
                              }
                        }
                        className={`relative max-w-[82%] sm:max-w-[68%] px-3.5 py-2 border shadow-md ${
                          isMine
                            ? "rounded-2xl rounded-tr-xs"
                            : "rounded-2xl rounded-tl-xs"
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

                        <div className="flex items-center justify-end gap-1.5 mt-1 text-[10px] opacity-80">
                          {msg.expiresAt && (
                            <span
                              style={{ color: theme.accent }}
                              className="inline-flex items-center gap-0.5 font-mono"
                            >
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
                          {isMine &&
                            (isOptimistic ? (
                              <Check className="w-3.5 h-3.5 opacity-70" />
                            ) : (
                              <CheckCheck
                                style={{ color: theme.accent }}
                                className="w-3.5 h-3.5"
                              />
                            ))}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer Bar ala WhatsApp (Attach + Kamera Langsung + Input + Mic/Send) */}
            <div
              style={{
                backgroundColor: theme.header,
                borderColor: theme.border,
              }}
              className="px-3 sm:px-5 py-3 border-t"
            >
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

                <div
                  style={{
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  }}
                  className="flex-1 flex items-center gap-1 border rounded-full px-2 py-1.5 transition"
                >
                  <button
                    type="button"
                    disabled={!sharedKey || uploadingMedia}
                    onClick={() => fileInputRef.current?.click()}
                    style={{ color: theme.accent }}
                    className="p-2 rounded-full hover:bg-white/10 disabled:opacity-40 transition"
                    title="Pilih Foto atau Video dari galeri"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    disabled={!sharedKey || uploadingMedia}
                    onClick={() => setShowCamera(true)}
                    style={{ color: theme.accent }}
                    className="p-2 rounded-full hover:bg-white/10 disabled:opacity-40 transition"
                    title="Foto langsung dari kamera"
                  >
                    <Camera className="w-4 h-4" />
                  </button>

                  <input
                    type="text"
                    disabled={!sharedKey}
                    value={textInput}
                    onChange={(e) => handleTypingChange(e.target.value)}
                    placeholder={
                      uploadingMedia
                        ? "Mengenkripsi & mengirim media..."
                        : sharedKey
                          ? "Ketik pesan rahasia..."
                          : "Menunggu pertukaran kunci E2EE..."
                    }
                    className="flex-1 bg-transparent px-1.5 py-1.5 text-sm placeholder:opacity-55 outline-none disabled:opacity-50"
                  />
                </div>

                {textInput.trim().length > 0 ? (
                  <button
                    type="submit"
                    disabled={!sharedKey}
                    style={{
                      background: `linear-gradient(135deg, ${theme.accent}, ${theme.accentDark})`,
                      color: theme.accentText,
                    }}
                    className="w-11 h-11 rounded-full disabled:opacity-40 flex items-center justify-center shadow-md transition shrink-0 hover:brightness-110"
                    title="Kirim pesan"
                  >
                    <Send className="w-5 h-5" />
                  </button>
                ) : (
                  <VoiceRecorder
                    disabled={!sharedKey || uploadingMedia}
                    onRecordingStateChange={(rec) => {
                      channelRef.current?.send({
                        type: "broadcast",
                        event: "typing",
                        payload: {
                          userId: user.id,
                          isTyping: rec,
                          activity: "recording",
                        },
                      });
                    }}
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

      {/* MODAL KAMERA LANGSUNG */}
      {showCamera && (
        <CameraCaptureModal
          onClose={() => setShowCamera(false)}
          onCapture={(blob) =>
            sendEncryptedMedia(blob, "image", "image/jpeg", "Foto Langsung")
          }
        />
      )}

      {/* MODAL CARI @USERNAME / CHAT BARU */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
            }}
            className="w-full max-w-md border rounded-3xl overflow-hidden shadow-2xl"
          >
            <div
              style={{
                backgroundColor: theme.header,
                borderColor: theme.border,
              }}
              className="px-5 py-4 border-b flex items-center justify-between"
            >
              <h3 className="text-sm font-semibold">Mulai Chat Rahasia</h3>
              <button
                type="button"
                onClick={() => setShowNewChat(false)}
                style={{ color: theme.muted }}
                className="p-1.5 rounded-full hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5">
              <div
                style={{
                  backgroundColor: theme.bg,
                  borderColor: theme.border,
                }}
                className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl mb-4 text-xs border"
              >
                {(
                  [
                    { id: "username", label: "Username", icon: AtSign },
                    { id: "invite", label: "Buat Kode", icon: KeyRound },
                    { id: "join", label: "Gabung", icon: Users },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = newChatTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setNewChatTab(tab.id);
                        setModalError("");
                      }}
                      style={
                        active
                          ? { backgroundColor: theme.accent, color: theme.accentText }
                          : { color: theme.muted }
                      }
                      className="py-2 rounded-xl font-medium flex items-center justify-center gap-1 transition"
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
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
                      <label
                        style={{ color: theme.muted }}
                        className="block text-xs mb-1.5"
                      >
                        Cari berdasarkan @username
                      </label>
                      <div className="relative">
                        <AtSign
                          style={{ color: theme.accent }}
                          className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                        />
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
                          style={{
                            backgroundColor: theme.bg,
                            borderColor: theme.border,
                          }}
                          className="w-full pl-10 pr-4 py-2.5 border rounded-2xl text-sm outline-none"
                          autoFocus
                        />
                      </div>
                    </div>

                    {searchingUsers && (
                      <div
                        style={{ color: theme.muted }}
                        className="flex items-center gap-2 text-xs px-1"
                      >
                        <Loader2
                          style={{ color: theme.accent }}
                          className="w-3.5 h-3.5 animate-spin"
                        />
                        <span>Mencari pengguna...</span>
                      </div>
                    )}

                    {!searchingUsers && searchResults.length > 0 && (
                      <div
                        style={{
                          backgroundColor: theme.bg,
                          borderColor: theme.border,
                        }}
                        className="max-h-44 overflow-y-auto rounded-2xl border divide-y divide-white/5"
                      >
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
                            className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-white/5 text-left transition"
                          >
                            <div
                              style={{
                                background: `linear-gradient(135deg, ${theme.bubbleOutFrom}, ${theme.bubbleOutTo})`,
                              }}
                              className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold text-white"
                            >
                              {getInitials(u.name)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">
                                {u.name}
                              </div>
                              <div
                                style={{ color: theme.accent }}
                                className="text-xs truncate"
                              >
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
                  <p
                    style={{ color: theme.muted }}
                    className="text-xs leading-relaxed"
                  >
                    Buat ruang rahasia baru dengan kode undangan 8 karakter.
                    Bagikan kode tersebut ke lawan bicara agar mereka bisa langsung
                    bergabung.
                  </p>
                )}

                {newChatTab === "join" && (
                  <div>
                    <label
                      style={{ color: theme.muted }}
                      className="block text-xs mb-1.5"
                    >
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
                      style={{
                        backgroundColor: theme.bg,
                        borderColor: theme.border,
                      }}
                      className="w-full px-4 py-2.5 border rounded-2xl text-sm font-mono tracking-widest uppercase outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={modalLoading}
                  style={{
                    background: `linear-gradient(135deg, ${theme.accent}, ${theme.accentDark})`,
                    color: theme.accentText,
                  }}
                  className="w-full py-3 rounded-2xl disabled:opacity-50 text-sm font-semibold flex items-center justify-center gap-2 shadow-md transition hover:brightness-110"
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
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
            }}
            className="w-full max-w-sm border rounded-3xl overflow-hidden shadow-2xl"
          >
            <div
              style={{
                backgroundColor: theme.header,
                borderColor: theme.border,
              }}
              className="px-5 py-4 border-b flex items-center justify-between"
            >
              <h3 className="text-sm font-semibold">
                {hasPin ? "Ganti PIN Login" : "Atur PIN Login Cepat"}
              </h3>
              <button
                type="button"
                onClick={() => setShowPinModal(false)}
                style={{ color: theme.muted }}
                className="p-1.5 rounded-full hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePin} className="p-5 space-y-4">
              <p
                style={{ color: theme.muted }}
                className="text-xs leading-relaxed"
              >
                Dengan PIN 6 digit, Anda bisa masuk kembali menggunakan{" "}
                <span style={{ color: theme.accent }}>@{user.username}</span> + PIN
                tanpa perlu meminta OTP email setiap kali login.
              </p>
              {pinNotice && (
                <div
                  style={{
                    backgroundColor: theme.surface,
                    borderColor: theme.accent,
                    color: theme.accent,
                  }}
                  className="px-3 py-2 rounded-xl border text-xs"
                >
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
                style={{
                  backgroundColor: theme.bg,
                  borderColor: theme.border,
                }}
                className="w-full px-4 py-3 border rounded-2xl text-center font-mono text-lg tracking-[0.5em] outline-none"
                autoFocus
              />
              <button
                type="submit"
                disabled={pinSaving || newPinInput.length !== 6}
                style={{
                  background: `linear-gradient(135deg, ${theme.accent}, ${theme.accentDark})`,
                  color: theme.accentText,
                }}
                className="w-full py-2.5 rounded-2xl disabled:opacity-50 text-sm font-semibold flex items-center justify-center gap-2 transition hover:brightness-110"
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
