"use client";

import React, { useState } from "react";
import { AtSign, Coffee, Loader2, LogOut, EyeOff, CheckCircle2 } from "lucide-react";
import type { ChatUser } from "@/types/chat";

interface UsernameSetupModalProps {
  user: ChatUser;
  onComplete: (updatedUser: ChatUser) => void;
  onPanicExit: () => void;
  onLogout: () => void;
}

const USERNAME_REGEX = /^[a-z0-9._]{3,24}$/;

export default function UsernameSetupModal({
  user,
  onComplete,
  onPanicExit,
  onLogout,
}: UsernameSetupModalProps) {
  const [username, setUsername] = useState("");
  const [name, setName] = useState(user.name || "");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const cleanUsername = username.trim().toLowerCase().replace(/^@+/, "");
  const isValid = USERNAME_REGEX.test(cleanUsername);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) {
      setError("Gunakan 3–24 karakter: huruf kecil, angka, titik, atau underscore.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: cleanUsername,
          name: name.trim() || cleanUsername,
          ...(pin.length === 6 ? { pin } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan username.");
        return;
      }
      onComplete(data.user);
    } catch {
      setError("Koneksi ke server gagal.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-[#140F0C] text-[#F6EDE6] flex items-center justify-center p-4">
      <div className="animate-ink-settle w-full max-w-md bg-[#1D1612] border border-[#3B2C23] rounded-3xl shadow-2xl overflow-hidden">
        {/* Top Bar */}
        <div className="px-6 py-5 bg-[#261D17] border-b border-[#3B2C23] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#C68B59] to-[#7A4B2A] flex items-center justify-center shadow-md">
              <Coffee className="w-5 h-5 text-[#140F0C]" />
            </div>
            <div>
              <h1 className="font-editorial italic text-xl leading-tight text-[#F6EDE6]">
                Identitas FeedMe
              </h1>
              <p className="text-xs text-[#B79F8E]">
                Wajib pasang @username agar teman bisa menemukan Anda
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onPanicExit}
            className="p-2 rounded-xl bg-[#33261E] hover:bg-[#423228] text-[#D4A373] transition"
            title="Kembali ke FeedMe Berita"
          >
            <EyeOff className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="rounded-2xl bg-[#261D17]/80 border border-[#3B2C23] p-3.5 text-xs text-[#B79F8E] leading-relaxed">
            Demi privasi, alamat email Anda (<span className="text-[#E2B07E]">{user.email}</span>)
            <strong className="text-[#F6EDE6]"> disembunyikan</strong> dari pengguna lain.
            Teman Anda akan mencari dan terhubung menggunakan <strong className="text-[#E2B07E]">@username</strong> Anda.
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-950/60 border border-rose-700/50 text-rose-200 text-xs">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#D8C5B6] mb-1.5">
              Username Unik <span className="text-[#C68B59]">*</span>
            </label>
            <div className="relative">
              <AtSign className="w-4 h-4 text-[#C68B59] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) =>
                  setUsername(
                    e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, "")
                  )
                }
                placeholder="misal: kopi.senja"
                maxLength={24}
                className="w-full pl-10 pr-10 py-3 bg-[#140F0C] border border-[#3B2C23] focus:border-[#C68B59] rounded-2xl text-sm text-[#F6EDE6] placeholder-[#7B6558] outline-none transition"
                autoFocus
              />
              {isValid && (
                <CheckCircle2 className="w-4 h-4 text-[#C68B59] absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
            </div>
            <p className="text-[11px] text-[#8A7263] mt-1.5">
              3–24 karakter: huruf kecil, angka, titik (.), atau garis bawah (_).
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D8C5B6] mb-1.5">
              Nama Tampilan
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama yang tampil di ruang chat"
              maxLength={40}
              className="w-full px-4 py-3 bg-[#140F0C] border border-[#3B2C23] focus:border-[#C68B59] rounded-2xl text-sm text-[#F6EDE6] placeholder-[#7B6558] outline-none transition"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D8C5B6] mb-1.5">
              PIN Login Cepat (6 Digit){" "}
              <span className="text-[#8A7263]">(opsional — agar login berikutnya tanpa OTP)</span>
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              placeholder="••••••"
              className="w-full px-4 py-3 bg-[#140F0C] border border-[#3B2C23] focus:border-[#C68B59] rounded-2xl text-center font-mono text-base tracking-[0.5em] text-[#F6EDE6] placeholder-[#5C4A3F] outline-none transition"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !isValid}
            className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#C68B59] to-[#A66E3E] hover:from-[#D49A68] hover:to-[#B57B48] disabled:opacity-45 text-[#140F0C] font-semibold text-sm flex items-center justify-center gap-2 shadow-lg transition"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <span>Simpan @{cleanUsername || "username"} & Mulai Chat</span>
            )}
          </button>

          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={onLogout}
              className="text-xs text-[#8A7263] hover:text-[#D4A373] flex items-center gap-1.5 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Ganti akun email</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
