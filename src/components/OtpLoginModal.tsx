"use client";

import React, { useState } from "react";
import { Shield, Mail, KeyRound, X, ArrowRight, Loader2 } from "lucide-react";
import { getOrCreateUserKeyPair } from "@/lib/crypto";
import type { ChatUser } from "@/types/chat";

interface OtpLoginModalProps {
  onClose: () => void;
  onSuccess: (user: ChatUser, privateKey: CryptoKey) => void;
}

export default function OtpLoginModal({ onClose, onSuccess }: OtpLoginModalProps) {
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setDevCode(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengirim OTP.");
        return;
      }

      setInfo(data.message || "Kode OTP telah dikirim.");
      if (data.devCode) {
        setDevCode(data.devCode);
      }
      setStep("otp");
    } catch {
      setError("Koneksi ke server gagal.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { publicKeyString, privateKey } =
        await getOrCreateUserKeyPair(normalizedEmail);

      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizedEmail,
          code: otp.trim(),
          publicKey: publicKeyString,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verifikasi OTP gagal.");
        return;
      }

      onSuccess(data.user, privateKey);
    } catch {
      setError("Terjadi kesalahan saat verifikasi.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0D0907]/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#1D1612] border border-[#3B2C23] rounded-3xl shadow-2xl overflow-hidden text-[#F6EDE6]">
        {/* Header */}
        <div className="px-6 py-4 bg-[#261D17] border-b border-[#3B2C23] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#C68B59] to-[#7A4B2A] flex items-center justify-center shadow-md">
              <Shield className="w-5 h-5 text-[#140F0C]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#F6EDE6]">FeedMe Vault</h2>
              <p className="text-xs text-[#B79F8E]">Login OTP Email • Enkripsi E2EE</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-[#B79F8E] hover:text-[#F6EDE6] hover:bg-[#33261E] transition"
            title="Kembali ke Berita"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-rose-950/60 border border-rose-700/50 text-rose-200 text-xs">
              {error}
            </div>
          )}

          {info && (
            <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-[#2F231B] border border-[#5A4131] text-[#E2B07E] text-xs">
              {info}
            </div>
          )}

          {devCode && (
            <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-[#3A291C] border border-[#C68B59]/45 text-[#F2D5B8] text-xs flex items-center justify-between">
              <span>Mode Dev Lokal — Kode OTP:</span>
              <button
                type="button"
                onClick={() => setOtp(devCode)}
                className="font-mono font-bold text-sm tracking-widest bg-[#C68B59]/25 px-2.5 py-1 rounded-xl hover:bg-[#C68B59]/40 transition text-[#F6EDE6]"
                title="Klik untuk isi otomatis"
              >
                {devCode}
              </button>
            </div>
          )}

          {step === "email" ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#D8C5B6] mb-1.5">
                  Alamat Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#C68B59] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full pl-10 pr-4 py-3 bg-[#140F0C] border border-[#3B2C23] rounded-2xl text-sm text-[#F6EDE6] placeholder-[#7B6558] focus:border-[#C68B59] outline-none transition"
                    autoFocus
                  />
                </div>
                <p className="text-[11px] text-[#8A7263] mt-1.5">
                  Email hanya digunakan untuk verifikasi OTP dan tidak ditampilkan ke pengguna lain.
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 bg-gradient-to-r from-[#C68B59] to-[#A66E3E] hover:from-[#D49A68] hover:to-[#B57B48] disabled:opacity-60 text-[#140F0C] font-semibold text-sm rounded-2xl flex items-center justify-center gap-2 shadow-lg transition"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>Kirim Kode OTP</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#D8C5B6] mb-1.5">
                  Kode OTP 6 Digit ({email})
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#C68B59] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="w-full pl-10 pr-4 py-3 bg-[#140F0C] border border-[#3B2C23] rounded-2xl text-center font-mono text-lg tracking-[0.5em] text-[#F6EDE6] placeholder-[#5C4A3F] focus:border-[#C68B59] outline-none transition"
                    autoFocus
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="w-full py-3 px-4 bg-gradient-to-r from-[#C68B59] to-[#A66E3E] hover:from-[#D49A68] hover:to-[#B57B48] disabled:opacity-50 text-[#140F0C] font-semibold text-sm rounded-2xl flex items-center justify-center gap-2 shadow-lg transition"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <span>Verifikasi & Masuk</span>
                )}
              </button>

              <div className="flex items-center justify-between text-xs text-[#B79F8E] pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStep("email");
                    setOtp("");
                    setError("");
                  }}
                  className="hover:text-[#F6EDE6] transition"
                >
                  Ganti email
                </button>
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={loading}
                  className="text-[#E2B07E] hover:text-[#F2D5B8] transition"
                >
                  Kirim ulang OTP
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
