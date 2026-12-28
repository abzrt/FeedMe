import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getSupabase } from "./supabase";
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  verifySessionToken,
  parseCookieFromHeader,
  type SessionPayload,
} from "./session";

export {
  SESSION_COOKIE_NAME,
  createSessionToken,
  verifySessionToken,
  parseCookieFromHeader,
  type SessionPayload,
};

export function hashOtp(email: string, code: string): string {
  const secret = process.env.JWT_SECRET || "secret-chat-dev-fallback-key";
  return crypto
    .createHmac("sha256", secret)
    .update(`${email.toLowerCase().trim()}:${code.trim()}`)
    .digest("hex");
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(pin, salt, 32);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export async function getSessionUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = await verifySessionToken(token);
  if (!payload) return null;

  const supabase = getSupabase();
  const { data } = await supabase
    .from("users")
    .select("id, email, username, name, public_key, pin_hash, created_at")
    .eq("id", payload.userId)
    .maybeSingle();

  if (!data) return null;

  return {
    id: data.id as string,
    email: data.email as string,
    username: (data.username as string | null) ?? null,
    name: data.name as string,
    publicKey: (data.public_key as string | null) ?? null,
    hasPin: Boolean(data.pin_hash),
    createdAt: data.created_at as string,
  };
}
