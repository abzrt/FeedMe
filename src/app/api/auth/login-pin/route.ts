import { NextRequest, NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  verifyPin,
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const identifier = String(body?.identifier || "")
      .trim()
      .toLowerCase()
      .replace(/^@+/, "");
    const pin = String(body?.pin || "").trim();
    const publicKey =
      typeof body?.publicKey === "string" ? body.publicKey : undefined;

    if (!identifier || !/^\d{6}$/.test(pin)) {
      return NextResponse.json(
        { error: "Masukkan email/@username dan PIN 6 digit yang valid." },
        { status: 400 }
      );
    }

    const supabase = getSupabase();
    const isEmail = identifier.includes("@");

    const { data: userRow } = await supabase
      .from("users")
      .select("id, email, username, name, public_key, pin_hash")
      .eq(isEmail ? "email" : "username", identifier)
      .maybeSingle();

    if (!userRow) {
      return NextResponse.json(
        { error: "Akun tidak ditemukan. Silakan masuk dengan OTP Email terlebih dahulu." },
        { status: 404 }
      );
    }

    if (!userRow.pin_hash) {
      return NextResponse.json(
        {
          error:
            "Akun ini belum mengatur PIN. Masuk sekali dengan OTP Email lalu aktifkan PIN di pengaturan.",
        },
        { status: 400 }
      );
    }

    if (!verifyPin(pin, userRow.pin_hash)) {
      return NextResponse.json(
        { error: "PIN salah. Silakan coba lagi atau gunakan OTP Email." },
        { status: 401 }
      );
    }

    let finalPublicKey = (userRow.public_key as string | null) ?? null;
    if (publicKey && publicKey !== finalPublicKey) {
      await supabase
        .from("users")
        .update({ public_key: publicKey, updated_at: new Date().toISOString() })
        .eq("id", userRow.id);
      finalPublicKey = publicKey;
    }

    const user = {
      id: userRow.id as string,
      email: userRow.email as string,
      username: (userRow.username as string | null) ?? null,
      name: userRow.name as string,
      publicKey: finalPublicKey,
      hasPin: true,
    };

    const token = await createSessionToken({ userId: user.id, email: user.email });

    const response = NextResponse.json({ ok: true, user });
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (err) {
    console.error("login-pin error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat masuk dengan PIN." },
      { status: 500 }
    );
  }
}
