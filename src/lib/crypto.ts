"use client";

/**
 * Modul Kriptografi End-to-End (E2EE) menggunakan Web Crypto API.
 * - Pertukaran kunci: ECDH (P-256)
 * - Enkripsi teks & media biner (foto, VN, video): AES-GCM 256-bit
 */

const KEY_STORAGE_PREFIX = "sc_e2ee_keypair_v1_";

interface StoredKeyPair {
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function getOrCreateUserKeyPair(email: string): Promise<{
  publicKeyString: string;
  privateKey: CryptoKey;
}> {
  const storageKey = `${KEY_STORAGE_PREFIX}${email.toLowerCase()}`;
  const raw = typeof window !== "undefined" ? localStorage.getItem(storageKey) : null;

  if (raw) {
    try {
      const parsed: StoredKeyPair = JSON.parse(raw);
      const privateKey = await crypto.subtle.importKey(
        "jwk",
        parsed.privateKeyJwk,
        { name: "ECDH", namedCurve: "P-256" },
        true,
        ["deriveKey"]
      );
      return {
        publicKeyString: JSON.stringify(parsed.publicKeyJwk),
        privateKey,
      };
    } catch {
      // Jika korup, buat pasangan kunci baru
    }
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveKey"]
  );

  const publicKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const privateKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);

  if (typeof window !== "undefined") {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ publicKeyJwk, privateKeyJwk } satisfies StoredKeyPair)
    );
  }

  return {
    publicKeyString: JSON.stringify(publicKeyJwk),
    privateKey: keyPair.privateKey,
  };
}

export async function deriveSharedAesKey(
  myPrivateKey: CryptoKey,
  peerPublicKeyString: string
): Promise<CryptoKey> {
  const peerJwk: JsonWebKey = JSON.parse(peerPublicKeyString);
  const peerPublicKey = await crypto.subtle.importKey(
    "jwk",
    peerJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  return crypto.subtle.deriveKey(
    { name: "ECDH", public: peerPublicKey },
    myPrivateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptText(
  sharedKey: CryptoKey,
  plaintext: string
): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    sharedKey,
    encoded
  );
  return {
    ciphertext: arrayBufferToBase64(encrypted),
    iv: arrayBufferToBase64(iv.buffer),
  };
}

export async function decryptText(
  sharedKey: CryptoKey,
  ciphertext: string,
  ivBase64: string
): Promise<string> {
  const iv = new Uint8Array(base64ToArrayBuffer(ivBase64));
  const data = base64ToArrayBuffer(ciphertext);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    sharedKey,
    data
  );
  return new TextDecoder().decode(decrypted);
}

export async function encryptBinary(
  sharedKey: CryptoKey,
  plainBuffer: ArrayBuffer
): Promise<{ encryptedBlob: Blob; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    sharedKey,
    plainBuffer
  );
  return {
    encryptedBlob: new Blob([encrypted], { type: "application/octet-stream" }),
    iv: arrayBufferToBase64(iv.buffer),
  };
}

export async function decryptBinary(
  sharedKey: CryptoKey,
  encryptedBuffer: ArrayBuffer,
  ivBase64: string,
  mimeType: string
): Promise<Blob> {
  const iv = new Uint8Array(base64ToArrayBuffer(ivBase64));
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    sharedKey,
    encryptedBuffer
  );
  return new Blob([decrypted], { type: mimeType });
}

/**
 * Fingerprint singkat dari kunci publik lawan bicara untuk verifikasi visual E2EE.
 */
export async function computeKeyFingerprint(publicKeyString: string): Promise<string> {
  const data = new TextEncoder().encode(publicKeyString);
  const hash = await crypto.subtle.digest("SHA-256", data);
  const bytes = Array.from(new Uint8Array(hash)).slice(0, 8);
  return bytes
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(" ");
}
