"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  ArrowUp,
  AtSign,
  Camera,
  Check,
  CheckCheck,
  ChevronLeft,
  Copy,
  EyeOff,
  Flame,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MessageSquarePlus,
  Palette,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Timer,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  computeKeyFingerprint,
  decryptText,
  deriveSharedAesKey,
  encryptBinary,
  encryptText,
} from "@/lib/crypto";
import { CHAT_THEMES, type ThemeId } from "@/lib/themes";
import { getRealtimeClient } from "@/lib/realtime";
import type { ChatRoom, ChatUser, EncryptedMessage } from "@/types/chat";
import VoiceRecorder from "./VoiceRecorder";
import MediaMessage from "./MediaMessage";
import CameraCaptureModal from "./CameraCaptureModal";
import CallOverlay, { type OutgoingCallRequest } from "./CallOverlay";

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

const THEME_STORAGE_KEY = "feedme_theme_v2";

function getInitials(name?: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMsg = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfMsg) / 86_400_000);
  if (diffDays === 0) return "Hari Ini";
  if (diffDays === 1) return "Kemarin";
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function SecretChatApp({
  user,
  privateKey,
  onPanicExit,
  onLogout,
}: SecretChatAppProps) {
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    if (typeof window === "undefined") return "crimson";
    const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
    return saved && saved in CHAT_THEMES ? saved : "crimson";
  });
  const theme = CHAT_THEMES[themeId];

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.style.setProperty("--fm-accent", theme.accent);
    }
  }, [theme.accent]);

  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [messages, setMessages] = useState<EncryptedMessage[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [sharedKey, setSharedKey] = useState<CryptoKey | null>(null);
  const [peerFingerprint, setPeerFingerprint] = useState<string>("");

  const [textInput, setTextInput] = useState("");
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [isRecordingVn, setIsRecordingVn] = useState(false);
  const [ttlSeconds, setTtlSeconds] = useState<number>(0);
  const [peerTyping, setPeerTyping] = useState<null | "typing" | "recording">(null);

  // Modals
  const [showNewChat, setShowNewChat] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [outgoingCall, setOutgoingCall] = useState<OutgoingCallRequest | null>(
    null
  );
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
  }, [messages.length, peerTyping]);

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

  // Kirim teks dengan Optimistic UI (0ms) + Realtime Broadcast (<100ms)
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
        setPinNotice("PIN 6 digit tersimpan. Login berikutnya bisa langsung pakai PIN.");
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
      className={`animate-shutter-reveal h-screen w-screen flex overflow-hidden transition-colors duration-300 ${windowBlurred ? "blur-xl select-none" : ""
        }`}
    >
      {/* SIDEBAR — iOS MESSAGES STYLE */}
      <aside
        style={{
          backgroundColor: theme.sidebar,
          borderColor: theme.border,
        }}
        className={`${activeRoom ? "hidden md:flex" : "flex"
          } w-full md:w-[360px] lg:w-[390px] border-r flex-col shrink-0 relative z-10`}
      >
        {/* Top Bar iOS Messages */}
        <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              style={{
                background: `linear-gradient(135deg, ${theme.accent}, ${theme.accentDark})`,
                color: theme.accentText,
              }}
              className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 shadow-sm"
            >
              {getInitials(user.name)}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight leading-none">
                Messages
              </h1>
              <div
                style={{ color: theme.muted }}
                className="font-tabular text-[11px] truncate mt-1"
              >
                @{user.username}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowThemePicker((v) => !v)}
              style={{ color: theme.accent }}
              className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.13] active:scale-95 flex items-center justify-center transition"
              title="Pilih Tema"
            >
              <Palette className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setModalError("");
                setShowNewChat(true);
              }}
              style={{
                backgroundColor: theme.accent,
                color: theme.accentText,
              }}
              className="w-9 h-9 rounded-full hover:brightness-110 active:scale-95 flex items-center justify-center shadow-sm transition"
              title="Mulai chat baru via @username"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onPanicExit}
              className="w-9 h-9 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 active:scale-95 flex items-center justify-center transition"
              title="Panic Exit — kembali ke FeedMe Berita (Esc 2x)"
            >
              <EyeOff className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              style={{ color: theme.muted }}
              className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 flex items-center justify-center transition"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Picker Tema Visual */}
        {showThemePicker && (
          <div
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
            }}
            className="animate-ink-settle px-4 py-3.5 border-b space-y-2.5"
          >
            <div className="flex items-center justify-between text-xs">
              <span
                style={{ color: theme.muted }}
                className="font-medium tracking-tight flex items-center gap-1.5"
              >
                <Sparkles style={{ color: theme.accent }} className="w-3.5 h-3.5" />
                Palet Ruang Rahasia
              </span>
              <button
                type="button"
                onClick={() => setShowThemePicker(false)}
                style={{ color: theme.subtle }}
                className="p-1 rounded-full hover:bg-white/10"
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
                      backgroundColor: t.bg,
                      borderColor: selected ? t.accent : t.border,
                      color: t.text,
                    }}
                    className="p-2.5 rounded-2xl border text-left transition active:scale-[0.98] hover:brightness-110 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium truncate">{t.name}</span>
                      <span
                        style={{ backgroundColor: t.swatch }}
                        className="w-3 h-3 rounded-full shrink-0"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <span
                        style={{ backgroundColor: t.bubbleIn }}
                        className="h-2 w-7 rounded-full"
                      />
                      <span
                        style={{ backgroundColor: t.bubbleOutFrom }}
                        className="h-2 w-9 rounded-full ml-auto"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Search Pill ala iPhone iMessages */}
        <div className="px-4 py-2.5">
          <div className="relative">
            <Search
              style={{ color: theme.subtle }}
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
            />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Search"
              style={{ color: theme.text }}
              className="w-full pl-9 pr-4 py-2 bg-white/[0.07] focus:bg-white/[0.11] rounded-full text-sm placeholder:opacity-50 outline-none transition"
            />
          </div>
        </div>

        {/* Daftar Percakapan */}
        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
          {filteredRooms.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-16 px-6">
              <p className="font-editorial italic text-2xl tracking-tight">
                Belum ada pesan.
              </p>
              <p
                style={{ color: theme.subtle }}
                className="text-xs mt-2 leading-relaxed max-w-[240px]"
              >
                Mulai korespondensi terenkripsi dengan mencari{" "}
                <span style={{ color: theme.accent }}>@username</span> teman Anda.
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
                className="mt-5 px-5 py-2.5 rounded-full text-xs font-semibold shadow-md hover:brightness-110 active:scale-95 transition"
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
                    borderColor: isSelected ? theme.bubbleOutBorder : "transparent",
                  }}
                  className="w-full text-left px-3 py-3 rounded-2xl border transition-all flex items-center gap-3.5 hover:bg-white/[0.04] active:scale-[0.99]"
                >
                  <div
                    style={{
                      background: `linear-gradient(135deg, ${theme.bubbleOutFrom}, ${theme.bubbleOutTo})`,
                      borderColor: theme.bubbleOutBorder,
                      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.16)",
                    }}
                    className="w-12 h-12 rounded-full border flex items-center justify-center text-sm font-semibold text-white shrink-0"
                  >
                    {peer ? getInitials(peer.name) : "#"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold tracking-[-0.01em] truncate">
                        {peer ? peer.name : `Ruang ${room.inviteCode}`}
                      </span>
                      {lastTime && (
                        <span
                          style={{ color: theme.subtle }}
                          className="font-tabular text-[11px] shrink-0"
                        >
                          {lastTime}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span
                        style={{ color: theme.muted }}
                        className="font-tabular text-xs truncate"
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
                          className="w-3 h-3 opacity-80"
                        />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Privasi & PIN */}
        <div
          style={{
            backgroundColor: theme.bg,
            borderColor: theme.border,
            color: theme.subtle,
          }}
          className="px-4 py-3 border-t flex items-center justify-between text-[11px]"
        >
          <div className="flex items-center gap-3.5">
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
            >
              <KeyRound className="w-3 h-3" />
              <span>{hasPin ? "Ganti PIN" : "Atur PIN"}</span>
            </button>
          </div>
          <span className="font-tabular tracking-wider uppercase text-[10px] opacity-70">
            FeedMe Salon
          </span>
        </div>
      </aside>

      {/* AREA CHAT UTAMA — iPHONE iMESSAGES PILL DESIGN */}
      <main
        style={{
          backgroundColor: theme.bg,
        }}
        className={`${activeRoom ? "flex" : "hidden md:flex"
          } flex-1 flex-col min-w-0 relative overflow-hidden`}
      >
        {/* Subtle breathing ambient glow (dihentikan otomatis saat prefers-reduced-motion) */}
        <div
          aria-hidden="true"
          style={{
            background: `radial-gradient(circle at 75% 20%, ${theme.accent}22 0%, transparent 55%)`,
          }}
          className="animate-ambient-drift pointer-events-none absolute inset-0"
        />

        {!activeRoom ? (
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div
              style={{
                borderColor: theme.bubbleOutBorder,
                background: `linear-gradient(145deg, ${theme.header}ee, ${theme.bg}ee)`,
                boxShadow: "0 24px 60px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08)",
              }}
              className="max-w-lg w-full rounded-[32px] border p-8 sm:p-10 backdrop-blur-md"
            >
              <div
                style={{ color: theme.accent }}
                className="font-tabular text-[11px] uppercase tracking-[0.22em] mb-4"
              >
                End-to-End Encrypted Salon
              </div>
              <h1 className="font-editorial italic text-4xl sm:text-5xl tracking-[-0.025em] leading-[1.05]">
                Private Correspondence.
              </h1>
              <p
                style={{ color: theme.muted }}
                className="text-sm mt-4 leading-relaxed max-w-sm mx-auto"
              >
                Pilih percakapan di sisi kiri atau hubungkan teman melalui{" "}
                <span style={{ color: theme.accent }} className="font-medium">
                  @username
                </span>
                . Setiap teks, foto langsung, voice note, dan video dikunci di perangkat Anda.
              </p>

              <div
                style={{ borderColor: theme.border, color: theme.subtle }}
                className="mt-7 pt-5 border-t grid grid-cols-3 gap-2 font-tabular text-[10px] tracking-wider uppercase"
              >
                <div>
                  <div style={{ color: theme.text }} className="font-semibold text-xs">
                    ECDH
                  </div>
                  <div>P-256</div>
                </div>
                <div>
                  <div style={{ color: theme.text }} className="font-semibold text-xs">
                    AES-GCM
                  </div>
                  <div>256-Bit</div>
                </div>
                <div>
                  <div style={{ color: theme.text }} className="font-semibold text-xs">
                    ESC × 2
                  </div>
                  <div>Panic Exit</div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Header Chat ala iPhone iMessages (Frosted Translucent Pill Header) */}
            <header
              style={{
                backgroundColor: `${theme.bg}cc`,
                borderColor: theme.border,
              }}
              className="relative z-20 px-3 sm:px-5 py-2.5 border-b backdrop-blur-xl flex items-center justify-between gap-2 shrink-0"
            >
              {/* Kiri: Tombol Back Pill iOS */}
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveRoomId(null)}
                  style={{ color: theme.accent }}
                  className="md:hidden h-9 px-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] active:scale-95 flex items-center gap-0.5 text-xs font-semibold transition"
                  aria-label="Kembali"
                >
                  <ChevronLeft className="w-4 h-4 -ml-0.5" />
                  <span>Chats</span>
                </button>

                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    style={{
                      background: `linear-gradient(135deg, ${theme.accent}, ${theme.accentDark})`,
                      color: theme.accentText,
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 shadow-xs"
                  >
                    {peerUser ? getInitials(peerUser.name) : "#"}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-[15px] font-semibold tracking-[-0.015em] truncate">
                        {peerUser
                          ? peerUser.name
                          : `Ruang ${activeRoom.inviteCode}`}
                      </h2>
                      {sharedKey ? (
                        <Lock
                          style={{ color: theme.accent }}
                          className="w-3 h-3 shrink-0"
                          aria-label="E2EE aktif"
                        />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      )}
                    </div>
                    <div
                      style={{ color: peerTyping ? theme.accent : theme.muted }}
                      className="text-[11px] truncate"
                    >
                      {peerTyping === "recording"
                        ? "merekam audio..."
                        : peerTyping === "typing"
                          ? "sedang mengetik..."
                          : peerUser?.username
                            ? `@${peerUser.username}`
                            : "Menunggu bergabung"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Kanan: Pill Controls (Call / Video / Invite / Timer / Burn) */}
              <div className="flex items-center gap-1.5 shrink-0">
                {peerUser && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setOutgoingCall({
                          callId: `call-${Date.now()}`,
                          peer: {
                            id: peerUser.id,
                            name: peerUser.name,
                            username: peerUser.username,
                          },
                          roomId: activeRoom.id,
                          callType: "audio",
                        })
                      }
                      style={{ color: theme.accent }}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] active:scale-95 flex items-center justify-center transition"
                      title="Panggilan Suara E2EE"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOutgoingCall({
                          callId: `call-${Date.now()}`,
                          peer: {
                            id: peerUser.id,
                            name: peerUser.name,
                            username: peerUser.username,
                          },
                          roomId: activeRoom.id,
                          callType: "video",
                        })
                      }
                      style={{ color: theme.accent }}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] active:scale-95 flex items-center justify-center transition"
                      title="Panggilan Video E2EE"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </>
                )}

                {!peerUser && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeRoom.inviteCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs flex items-center gap-1.5 transition active:scale-95"
                  >
                    {copiedCode ? (
                      <Check style={{ color: theme.accent }} className="w-3.5 h-3.5" />
                    ) : (
                      <Copy style={{ color: theme.accent }} className="w-3.5 h-3.5" />
                    )}
                    <span className="font-tabular">{activeRoom.inviteCode}</span>
                  </button>
                )}

                <div className="flex items-center gap-1 bg-white/[0.07] rounded-full px-2.5 py-1.5">
                  <Timer style={{ color: theme.accent }} className="w-3.5 h-3.5" />
                  <select
                    value={ttlSeconds}
                    onChange={(e) => handleTtlChange(Number(e.target.value))}
                    className="bg-transparent border-0 ring-0 text-xs outline-none focus:outline-none focus-visible:outline-none cursor-pointer"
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

                <button
                  type="button"
                  onClick={handleBurnChat}
                  className="w-9 h-9 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center active:scale-95 transition"
                  title="Burn Chat: hapus permanen semua pesan & media"
                >
                  <Flame className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Daftar Pesan — Gelembung Pill iPhone iMessages */}
            <div className="relative z-10 flex-1 overflow-y-auto px-3 sm:px-6 py-4">
              <div className="flex justify-center mb-4">
                <span
                  style={{ color: theme.subtle }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] text-[11px]"
                >
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>iMessage E2EE • Terenkripsi penuh</span>
                </span>
              </div>

              {!sharedKey ? (
                <div
                  style={{
                    backgroundColor: theme.header,
                    borderColor: theme.border,
                  }}
                  className="max-w-sm mx-auto my-10 p-6 rounded-3xl border text-center"
                >
                  <KeyRound
                    style={{ color: theme.accent }}
                    className="w-7 h-7 mx-auto mb-3"
                  />
                  <p className="text-base font-semibold">
                    Menunggu Pertukaran Kunci
                  </p>
                  <p
                    style={{ color: theme.muted }}
                    className="text-xs mt-2 leading-relaxed"
                  >
                    {!peerUser
                      ? `Bagikan kode undangan "${activeRoom.inviteCode}" ke lawan bicara.`
                      : "Lawan bicara belum mengaktifkan kunci perangkat. Minta mereka membuka FeedMe sekali."}
                  </p>
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-14 space-y-1">
                  <p className="text-base font-medium opacity-75">
                    Belum ada pesan
                  </p>
                  <p style={{ color: theme.subtle }} className="text-xs">
                    Kirim pesan teks, foto langsung, voice note, atau video pertama Anda.
                  </p>
                </div>
              ) : (
                messages.map((msg, idx) => {
                  const isMine = msg.senderId === user.id;
                  const isOptimistic = msg.id.startsWith("opt-");
                  const plainText = decryptedMap[msg.id] ?? "Mendekripsi...";

                  const prev = idx > 0 ? messages[idx - 1] : null;
                  const next = idx < messages.length - 1 ? messages[idx + 1] : null;
                  const sameSenderAsPrev = prev?.senderId === msg.senderId;
                  const sameSenderAsNext = next?.senderId === msg.senderId;
                  const currentDay = formatDateDivider(msg.createdAt);
                  const prevDay = prev ? formatDateDivider(prev.createdAt) : null;
                  const showDateDivider = currentDay !== prevDay;
                  const isLastInGroup =
                    !sameSenderAsNext ||
                    (next ? formatDateDivider(next.createdAt) !== currentDay : true);

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && (
                        <div className="flex justify-center my-4">
                          <span
                            style={{ color: theme.subtle }}
                            className="font-tabular px-3 py-1 rounded-full bg-white/[0.06] text-[11px] font-medium"
                          >
                            {currentDay}
                          </span>
                        </div>
                      )}

                      <div
                        className={`animate-ink-settle flex flex-col ${isMine ? "items-end" : "items-start"
                          } ${sameSenderAsPrev && !showDateDivider ? "mt-[3px]" : "mt-3"}`}
                      >
                        <div
                          style={
                            isMine
                              ? {
                                background: `linear-gradient(180deg, ${theme.bubbleOutFrom}, ${theme.bubbleOutTo})`,
                                color: "#FFFFFF",
                              }
                              : {
                                backgroundColor: theme.bubbleIn,
                                color: theme.text,
                              }
                          }
                          className={`relative max-w-[80%] sm:max-w-[64%] ${msg.type === "text" ? "px-4 py-2.5" : "p-2"
                            } ${isMine
                              ? isLastInGroup
                                ? "rounded-[22px] rounded-br-[6px]"
                                : "rounded-[22px]"
                              : isLastInGroup
                                ? "rounded-[22px] rounded-bl-[6px]"
                                : "rounded-[22px]"
                            }`}
                        >
                          {msg.media && msg.type !== "text" && (
                            <MediaMessage
                              type={msg.type}
                              media={msg.media}
                              sharedKey={sharedKey}
                              accent={theme.accent}
                              surface={theme.surface}
                            />
                          )}

                          {msg.type === "text" && (
                            <p className="text-[15px] whitespace-pre-wrap break-words leading-[1.42]">
                              {plainText}
                            </p>
                          )}

                          {msg.expiresAt && (
                            <div className="font-tabular flex items-center justify-end gap-1 mt-1 text-[10px] opacity-85">
                              <Timer className="w-2.5 h-2.5" />
                              <span>{formatRemaining(msg.expiresAt)}</span>
                            </div>
                          )}
                        </div>

                        {/* Status & waktu ringkas di bawah bubble terakhir grup (gaya iMessages) */}
                        {isLastInGroup && (
                          <div
                            style={{ color: theme.subtle }}
                            className="font-tabular flex items-center gap-1 mt-1 px-1.5 text-[10px]"
                          >
                            <span>
                              {new Date(msg.createdAt).toLocaleTimeString("id-ID", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                            {isMine &&
                              (isOptimistic ? (
                                <Check className="w-3 h-3 opacity-60" />
                              ) : (
                                <>
                                  <span>• Terkirim</span>
                                  <CheckCheck
                                    style={{ color: theme.accent }}
                                    className="w-3 h-3"
                                  />
                                </>
                              ))}
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })
              )}

              {/* Live Typing Pill ala iMessages */}
              {peerTyping && (
                <div className="animate-ink-settle flex justify-start mt-3">
                  <div
                    style={{ backgroundColor: theme.bubbleIn }}
                    className="px-4 py-3 rounded-full flex items-center gap-1.5"
                  >
                    <span
                      style={{ backgroundColor: theme.muted }}
                      className="typing-dot-1 w-2 h-2 rounded-full"
                    />
                    <span
                      style={{ backgroundColor: theme.muted }}
                      className="typing-dot-2 w-2 h-2 rounded-full"
                    />
                    <span
                      style={{ backgroundColor: theme.muted }}
                      className="typing-dot-3 w-2 h-2 rounded-full"
                    />
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Bottom Pill Composer ala iPhone iMessages */}
            <div
              style={{ backgroundColor: `${theme.bg}e6` }}
              className="relative z-20 px-3 sm:px-5 pb-3.5 pt-2 backdrop-blur-xl"
            >
              <form
                onSubmit={handleSendText}
                className="max-w-3xl mx-auto flex items-center gap-2"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={handleFilePick}
                  className="hidden"
                />

                {/* Tombol + Galeri, Kamera, & Input disembunyikan saat merekam VN agar tidak overlap */}
                {!isRecordingVn && (
                  <>
                    <button
                      type="button"
                      disabled={!sharedKey || uploadingMedia}
                      onClick={() => fileInputRef.current?.click()}
                      style={{ color: theme.text }}
                      className="w-9 h-9 rounded-full bg-white/[0.1] hover:bg-white/[0.16] active:scale-95 disabled:opacity-40 flex items-center justify-center transition shrink-0"
                      title="Pilih Foto atau Video dari galeri"
                    >
                      <Plus className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      disabled={!sharedKey || uploadingMedia}
                      onClick={() => setShowCamera(true)}
                      style={{ color: theme.text }}
                      className="w-9 h-9 rounded-full bg-white/[0.1] hover:bg-white/[0.16] active:scale-95 disabled:opacity-40 flex items-center justify-center transition shrink-0"
                      title="Foto langsung dari kamera"
                    >
                      <Camera className="w-[18px] h-[18px]" />
                    </button>

                    {/* Pill Input iMessage dengan Tombol Panah Kirim di Dalam */}
                    <div className="flex-1 min-w-0 flex items-center gap-1.5 bg-white/[0.06] border border-white/[0.14] focus-within:border-white/30 rounded-full pl-4 pr-1.5 py-1 transition">
                      <input
                        type="text"
                        disabled={!sharedKey}
                        value={textInput}
                        onChange={(e) => handleTypingChange(e.target.value)}
                        placeholder={
                          uploadingMedia
                            ? "Mengenkripsi media..."
                            : sharedKey
                              ? "Message"
                              : "Menunggu kunci E2EE..."
                        }
                        className="flex-1 min-w-0 bg-transparent border-0 ring-0 py-1.5 text-[15px] placeholder:opacity-45 outline-none focus:outline-none focus-visible:outline-none disabled:opacity-50"
                      />

                      {textInput.trim().length > 0 && (
                        <button
                          type="submit"
                          disabled={!sharedKey}
                          style={{
                            backgroundColor: theme.accent,
                            color: theme.accentText,
                          }}
                          className="w-8 h-8 rounded-full disabled:opacity-40 flex items-center justify-center transition shrink-0 hover:brightness-110 active:scale-90"
                          title="Kirim pesan"
                        >
                          <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                        </button>
                      )}
                    </div>
                  </>
                )}

                {textInput.trim().length === 0 && (
                  <VoiceRecorder
                    disabled={!sharedKey || uploadingMedia}
                    accent={theme.accent}
                    accentText={theme.accentText}
                    onRecordingStateChange={(rec) => {
                      setIsRecordingVn(rec);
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

      {/* OVERLAY PANGGILAN SUARA & VIDEO (WebRTC E2EE) */}
      <CallOverlay
        currentUser={user}
        accent={theme.accent}
        outgoingRequest={outgoingCall}
        onClearOutgoing={() => setOutgoingCall(null)}
        onPanicExit={onPanicExit}
      />

      {/* MODAL KAMERA LANGSUNG */}
      {showCamera && (
        <CameraCaptureModal
          accent={theme.accent}
          accentText={theme.accentText}
          onClose={() => setShowCamera(false)}
          onCapture={(blob) =>
            sendEncryptedMedia(blob, "image", "image/jpeg", "Foto Langsung")
          }
        />
      )}

      {/* MODAL CARI @USERNAME / CHAT BARU */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
            }}
            className="animate-ink-settle w-full max-w-md border rounded-3xl overflow-hidden shadow-2xl"
          >
            <div
              style={{
                backgroundColor: theme.header,
                borderColor: theme.border,
              }}
              className="px-5 py-4 border-b flex items-center justify-between"
            >
              <h3 className="font-editorial italic text-xl">Mulai Chat Rahasia</h3>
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
                        className="max-h-56 overflow-y-auto rounded-2xl border divide-y divide-white/5"
                      >
                        {searchResults.map((u) => (
                          <div
                            key={u.id}
                            className="w-full px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                style={{
                                  background: `linear-gradient(135deg, ${theme.bubbleOutFrom}, ${theme.bubbleOutTo})`,
                                }}
                                className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-semibold text-white shrink-0"
                              >
                                {getInitials(u.name)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold truncate">
                                  @{u.username}
                                </div>
                                <div
                                  style={{ color: theme.muted }}
                                  className="text-xs truncate"
                                >
                                  {u.name}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                connectRoom({
                                  mode: "username",
                                  peerUsername: u.username,
                                })
                              }
                              style={{
                                backgroundColor: theme.accent,
                                color: theme.accentText,
                              }}
                              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 hover:brightness-110 active:scale-95 transition"
                            >
                              Chat
                            </button>
                          </div>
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
                      className="font-tabular w-full px-4 py-2.5 border rounded-2xl text-sm tracking-widest uppercase outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={modalLoading}
                  className="w-full py-3.5 rounded-xl bg-white hover:bg-[#E5E5E5] disabled:opacity-45 text-[#111111] text-sm font-semibold flex items-center justify-center gap-2 shadow-md transition active:scale-[0.98]"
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
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
            }}
            className="animate-ink-settle w-full max-w-sm border rounded-3xl overflow-hidden shadow-2xl"
          >
            <div
              style={{
                backgroundColor: theme.header,
                borderColor: theme.border,
              }}
              className="px-5 py-4 border-b flex items-center justify-between"
            >
              <h3 className="font-editorial italic text-xl">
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
                className="font-tabular w-full px-4 py-3 border rounded-2xl text-center text-lg tracking-[0.5em] outline-none"
                autoFocus
              />
              <button
                type="submit"
                disabled={pinSaving || newPinInput.length !== 6}
                className="w-full py-3 rounded-xl bg-white hover:bg-[#E5E5E5] disabled:opacity-45 text-[#111111] text-sm font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98]"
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
