"use client";

import React, { useState } from "react";
import { CheckCircle2, ChevronLeft, Loader2, Plus } from "lucide-react";
import { CHAT_THEMES, type ThemeId } from "@/lib/themes";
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
  const [selectedTheme, setSelectedTheme] = useState<ThemeId>("crimson");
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
      if (typeof window !== "undefined") {
        localStorage.setItem("feedme_theme_v1", selectedTheme);
      }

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
    <div className="min-h-screen w-screen bg-[#111111] text-white flex items-stretch sm:items-center justify-center sm:p-4">
      <div className="animate-ink-settle w-full sm:max-w-[430px] bg-[#111111] sm:border sm:border-[#262626] sm:rounded-[28px] px-6 py-7 flex flex-col justify-between shadow-2xl">
        <div>
          {/* Top Bar */}
          <div className="flex items-center justify-between mb-7">
            <button
              type="button"
              onClick={onPanicExit}
              aria-label="Kembali ke Berita"
              className="w-10 h-10 rounded-xl bg-[#242424] hover:bg-[#303030] active:scale-95 flex items-center justify-center text-white transition"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="text-sm font-medium text-[#DC2626] hover:text-[#EF4444] transition"
            >
              Ganti Akun
            </button>
          </div>

          <h1 className="text-[26px] font-bold tracking-tight text-white">
            Select Preferences
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1.5 leading-relaxed">
            Pasang <span className="text-white font-medium">@username</span> unik Anda dan pilih tema tampilan ruang chat FeedMe.
          </p>

          {error && (
            <div className="mt-4 px-4 py-3 rounded-xl bg-[#2A0E0E] border border-[#5C1919] text-[#FCA5A5] text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#A1A1AA]">
                Username Unik <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <span className="text-[#DC2626] font-semibold absolute left-4 top-1/2 -translate-y-1/2">
                  @
                </span>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) =>
                    setUsername(
                      e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, "")
                    )
                  }
                  placeholder="nama.anda"
                  maxLength={24}
                  className="w-full pl-9 pr-4 py-3.5 bg-[#242424] border border-transparent focus:border-[#DC2626] rounded-xl text-sm text-white placeholder-[#71717A] outline-none transition"
                  autoFocus
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#A1A1AA]">
                  Nama Tampilan
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama Anda"
                  maxLength={40}
                  className="w-full px-3.5 py-3 bg-[#242424] border border-transparent focus:border-[#DC2626] rounded-xl text-sm text-white placeholder-[#71717A] outline-none transition"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#A1A1AA]">
                  PIN 6 Digit (opsional)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••••"
                  className="font-tabular w-full px-3.5 py-3 bg-[#242424] border border-transparent focus:border-[#DC2626] rounded-xl text-center text-sm tracking-[0.35em] text-white placeholder-[#71717A] outline-none transition"
                />
              </div>
            </div>

            {/* Pill Chips Pilihan Tema ala Screen 2 */}
            <div className="space-y-2.5 pt-1">
              <label className="block text-xs font-medium text-[#A1A1AA]">
                Tema Ruang Chat
              </label>
              <div className="flex flex-wrap gap-2">
                {Object.values(CHAT_THEMES).map((t) => {
                  const active = selectedTheme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTheme(t.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition active:scale-95 ${
                        active
                          ? "bg-[#C81E1E] text-white"
                          : "bg-[#242424] text-[#D4D4D8] hover:bg-[#303030]"
                      }`}
                    >
                      {active ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 text-[#A1A1AA]" />
                      )}
                      <span>{t.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3">
              <button
                type="submit"
                disabled={loading || !isValid}
                className="w-full py-3.5 px-4 bg-white hover:bg-[#E5E5E5] disabled:opacity-40 text-[#111111] font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Continue"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
