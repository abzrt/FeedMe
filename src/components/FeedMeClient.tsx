"use client";

import React, { useState } from "react";
import NewsFeedDecoy from "@/components/NewsFeedDecoy";
import OtpLoginModal from "@/components/OtpLoginModal";
import UsernameSetupModal from "@/components/UsernameSetupModal";
import SecretChatApp from "@/components/SecretChatApp";
import { getOrCreateUserKeyPair } from "@/lib/crypto";
import type { ChatUser } from "@/types/chat";
import type { NewsArticle } from "@/lib/news";

interface FeedMeClientProps {
  initialArticles: NewsArticle[];
}

export default function FeedMeClient({ initialArticles }: FeedMeClientProps) {
  // Aplikasi SELALU dibuka dalam mode penyamaran FeedMe Berita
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
    if (!user.username) {
      return (
        <UsernameSetupModal
          user={user}
          onComplete={(updatedUser) => setUser(updatedUser)}
          onPanicExit={handlePanicExit}
          onLogout={handleLogout}
        />
      );
    }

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
      <NewsFeedDecoy
        initialArticles={initialArticles}
        onSecretTrigger={handleSecretTrigger}
      />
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
