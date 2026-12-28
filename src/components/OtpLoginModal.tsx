"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, Clock, Loader2 } from "lucide-react";
import { getOrCreateUserKeyPair } from "@/lib/crypto";
import type { ChatUser } from "@/types/chat";

interface OtpLoginModalProps {
  onClose: () => void;
  onSuccess: (user: ChatUser, privateKey: CryptoKey) => void;
}

export default function OtpLoginModal({ onClose, onSuccess }: OtpLoginModalProps) {
  const [authTab, setAuthTab] = useState<"otp" | "pin">("otp");
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otpDigits, setOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [expiresInSec, setExpiresInSec] = useState<number>(300);

  // State Login PIN
  const [identifier, setIdentifier] = useState("");
  const [pinDigits, setPinDigits] = useState<string[]>(["", "", "", "", "", ""]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);

  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const pinRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (step !== "otp" || authTab !== "otp") return;
    const timer = setInterval(() => {
      setExpiresInSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, authTab]);

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const handleDigitChange = (
    index: number,
    value: string,
    digits: string[],
    setDigits: React.Dispatch<React.SetStateAction<string[]>>,
    refs: React.MutableRefObject<Array<HTMLInputElement | null>>
  ) => {
    const cleaned = value.replace(/\D/g, "");
    if (cleaned.length > 1) {
      // Paste 6 digit langsung
      const next = [...digits];
      for (let i = 0; i < 6; i++) {
        next[i] = cleaned[i] || "";
      }
      setDigits(next);
      const focusIdx = Math.min(cleaned.length, 5);
      refs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    if (cleaned && index < 5) {
      refs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
    digits: string[],
    refs: React.MutableRefObject<Array<HTMLInputElement | null>>
  ) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
  };

  const handleRequestOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError("");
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

      if (data.devCode) {
        setDevCode(data.devCode);
      }
      setOtpDigits(["", "", "", "", "", ""]);
      setExpiresInSec(300);
      setStep("otp");
      setTimeout(() => otpRefs.current[0]?.focus(), 80);
    } catch {
      setError("Koneksi ke server gagal.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otpDigits.join("");
    if (code.length !== 6) return;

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
          code,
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

  const handlePinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const pin = pinDigits.join("");
    if (pin.length !== 6 || !identifier.trim()) return;

    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          pin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login PIN gagal.");
        return;
      }

      const loggedUser: ChatUser = data.user;
      const { publicKeyString, privateKey } = await getOrCreateUserKeyPair(
        loggedUser.email
      );

      if (loggedUser.publicKey !== publicKeyString) {
        await fetch("/api/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publicKey: publicKeyString }),
        });
        loggedUser.publicKey = publicKeyString;
      }

      onSuccess(loggedUser, privateKey);
    } catch {
      setError("Terjadi kesalahan saat masuk dengan PIN.");
    } finally {
      setLoading(false);
    }
  };

  const renderSixBoxes = (
    digits: string[],
    setDigits: React.Dispatch<React.SetStateAction<string[]>>,
    refs: React.MutableRefObject<Array<HTMLInputElement | null>>,
    masked: boolean
  ) => (
    <div className="flex items-center justify-between gap-2">
      {[0, 1, 2].map((i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type={masked ? "password" : "text"}
          inputMode="numeric"
          maxLength={6}
          value={digits[i]}
          onChange={(e) => handleDigitChange(i, e.target.value, digits, setDigits, refs)}
          onKeyDown={(e) => handleDigitKeyDown(i, e, digits, refs)}
          className="font-tabular w-full h-13 sm:h-14 bg-[#2A2A2A] focus:bg-[#323232] border border-transparent focus:border-[#DC2626] rounded-xl text-center text-lg font-semibold text-white outline-none transition"
        />
      ))}
      <span className="text-[#71717A] font-semibold px-0.5 select-none">-</span>
      {[3, 4, 5].map((i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type={masked ? "password" : "text"}
          inputMode="numeric"
          maxLength={6}
          value={digits[i]}
          onChange={(e) => handleDigitChange(i, e.target.value, digits, setDigits, refs)}
          onKeyDown={(e) => handleDigitKeyDown(i, e, digits, refs)}
          className="font-tabular w-full h-13 sm:h-14 bg-[#2A2A2A] focus:bg-[#323232] border border-transparent focus:border-[#DC2626] rounded-xl text-center text-lg font-semibold text-white outline-none transition"
        />
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-[#111111]/95 sm:bg-black/80 backdrop-blur-sm flex items-stretch sm:items-center justify-center sm:p-4">
      <div className="animate-ink-settle w-full sm:max-w-[410px] bg-[#111111] sm:border sm:border-[#262626] sm:rounded-[28px] px-6 py-7 flex flex-col justify-between sm:justify-start min-h-screen sm:min-h-0 shadow-2xl text-white">
        <div>
          {/* Top Bar: Back Button + Crimson Action Link */}
          <div className="flex items-center justify-between mb-8">
            <button
              type="button"
              onClick={() => {
                if (authTab === "otp" && step === "otp") {
                  setStep("email");
                  setError("");
                } else {
                  onClose();
                }
              }}
              aria-label="Kembali"
              className="w-10 h-10 rounded-xl bg-[#242424] hover:bg-[#303030] active:scale-95 flex items-center justify-center text-white transition"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setAuthTab((t) => (t === "otp" ? "pin" : "otp"));
                setError("");
              }}
              className="text-sm font-medium text-[#DC2626] hover:text-[#EF4444] transition"
            >
              {authTab === "otp" ? "Login PIN" : "Pakai OTP Email"}
            </button>
          </div>

          {error && (
            <div className="mb-5 px-4 py-3 rounded-xl bg-[#2A0E0E] border border-[#5C1919] text-[#FCA5A5] text-xs">
              {error}
            </div>
          )}

          {devCode && authTab === "otp" && step === "otp" && (
            <div className="mb-5 px-4 py-2.5 rounded-xl bg-[#242424] border border-[#383838] text-xs text-[#D4D4D8] flex items-center justify-between">
              <span>Kode Dev OTP:</span>
              <button
                type="button"
                onClick={() => setOtpDigits(devCode.split("").slice(0, 6))}
                className="font-tabular font-bold text-sm tracking-widest text-white bg-[#DC2626] px-2.5 py-1 rounded-lg"
              >
                {devCode}
              </button>
            </div>
          )}

          {authTab === "pin" ? (
            <form onSubmit={handlePinLogin} className="space-y-6">
              <div>
                <h2 className="text-[26px] font-bold tracking-tight text-white">
                  Login PIN
                </h2>
                <p className="text-sm text-[#A1A1AA] mt-2 leading-relaxed">
                  Masukkan <span className="text-white font-medium">@username</span> atau email beserta PIN 6 digit Anda.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#A1A1AA]">
                  Email atau @username
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="username atau nama@email.com"
                  className="w-full px-4 py-3.5 bg-[#242424] border border-transparent focus:border-[#DC2626] rounded-xl text-sm text-white placeholder-[#71717A] outline-none transition"
                  autoFocus
                />
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-[#A1A1AA]">
                  Masukkan PIN 6 Digit
                </label>
                {renderSixBoxes(pinDigits, setPinDigits, pinRefs, true)}
              </div>

              <button
                type="submit"
                disabled={loading || pinDigits.join("").length !== 6 || !identifier.trim()}
                className="w-full py-3.5 px-4 bg-white hover:bg-[#E5E5E5] disabled:opacity-40 text-[#111111] font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Masuk Sekarang"}
              </button>
            </form>
          ) : step === "email" ? (
            <form onSubmit={handleRequestOtp} className="space-y-6">
              <div>
                <h2 className="text-[26px] font-bold tracking-tight text-white">
                  OTP Verification
                </h2>
                <p className="text-sm text-[#A1A1AA] mt-2 leading-relaxed">
                  Masukkan alamat email Anda untuk menerima kode verifikasi 6 digit.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#A1A1AA]">
                  Alamat Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full px-4 py-3.5 bg-[#242424] border border-transparent focus:border-[#DC2626] rounded-xl text-sm text-white placeholder-[#71717A] outline-none transition"
                  autoFocus
                />
              </div>

              <button
                type="submit"
                disabled={loading || !email.trim()}
                className="w-full py-3.5 px-4 bg-white hover:bg-[#E5E5E5] disabled:opacity-40 text-[#111111] font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Kirim Kode OTP"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <div>
                <h2 className="text-[26px] font-bold tracking-tight text-white">
                  OTP Verification
                </h2>
                <p className="text-sm text-[#A1A1AA] mt-2 leading-relaxed">
                  Masukkan 6 digit kode yang dikirim ke email{" "}
                  <span className="text-white font-semibold break-all">{email}</span>
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="block text-xs font-medium text-[#D4D4D8]">
                  Enter Code
                </label>
                {renderSixBoxes(otpDigits, setOtpDigits, otpRefs, false)}
              </div>

              {/* Strip Merah Gelap Expiry + Resend Code */}
              <div className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-[#2A0E0E] text-xs">
                <div className="flex items-center gap-1.5 text-[#EF4444]">
                  <Clock className="w-3.5 h-3.5" />
                  <span className="font-tabular">
                    Kode berlaku: {formatCountdown(expiresInSec)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleRequestOtp()}
                  className="font-semibold text-white hover:text-[#FCA5A5] transition"
                >
                  Kirim Ulang
                </button>
              </div>

              <button
                type="submit"
                disabled={loading || otpDigits.join("").length !== 6}
                className="w-full py-3.5 px-4 bg-white hover:bg-[#E5E5E5] disabled:opacity-40 text-[#111111] font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Verify Code"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
