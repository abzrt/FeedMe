"use client";

import React, { useState } from "react";
import NewsFeedDecoy from "@/components/NewsFeedDecoy";
import OtpLoginModal from "@/components/OtpLoginModal";
import SecretChatApp from "@/components/SecretChatApp";
import { getOrCreateUserKeyPair } from "@/lib/crypto";
import type { ChatUser } from "@/types/chat";

export default function HomePage() {
  // Aplikasi SELALU dibuka dalam mode penyamaran Google News Feed
  const [mode, setMode] = useState<"decoy" | "chat">("decoy");
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [user, setUser] = useState<ChatUser | null>(null);
  const [privateKey, setPrivateKey] = useState<CryptoKey | null>(null);

  const handleSecretTrigger = async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          const { publicKeyString, privateKey: pk } =
            await getOrCreateUserKeyPair(data.user.email);

          // Pastikan kunci publik di server selalu sinkron dengan perangkat ini
          if (data.user.publicKey !== publicKeyString) {
            await fetch("/api/auth/me", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ publicKey: publicKeyString }),
            });
            data.user.publicKey = publicKeyString;
          }

          setUser(data.user);
          setPrivateKey(pk);
          setMode("chat");
          return;
        }
      }
    } catch {
      // Fallback ke modal OTP
    }

    setShowOtpModal(true);
  };

  const handlePanicExit = () => {
    // Kembali instan ke Google Feed dan bersihkan state chat dari tampilan
    setMode("decoy");
    setShowOtpModal(false);
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setPrivateKey(null);
    setMode("decoy");
  };

  if (mode === "chat" && user && privateKey) {
    return (
      <SecretChatApp
        user={user}
        privateKey={privateKey}
        onPanicExit={handlePanicExit}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <>
      <NewsFeedDecoy onSecretTrigger={handleSecretTrigger} />
      {showOtpModal && (
        <OtpLoginModal
          onClose={() => setShowOtpModal(false)}
          onSuccess={(loggedInUser, pk) => {
            setUser(loggedInUser);
            setPrivateKey(pk);
            setShowOtpModal(false);
            setMode("chat");
          }}
        />
      )}
    </>
  );
}
