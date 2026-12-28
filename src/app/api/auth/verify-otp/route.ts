import { NextRequest, NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import {
  createSessionToken,
  hashOtp,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = String(body?.email || "").trim().toLowerCase();
    const code = String(body?.code || "").trim();
    const nameInput = String(body?.name || "").trim();
    const publicKey = typeof body?.publicKey === "string" ? body.publicKey : undefined;

    if (!email || !/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: "Masukkan email dan kode OTP 6 digit yang valid." },
        { status: 400 }
      );
    }

    const supabase = getSupabase();

    const { data: latestOtp } = await supabase
      .from("otp_codes")
      .select("id, code_hash, attempts, expires_at")
      .eq("email", email)
      .eq("used", false)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!latestOtp) {
      return NextResponse.json(
        { error: "Kode OTP tidak ditemukan. Silakan minta kode baru." },
        { status: 400 }
      );
    }

    if (new Date(latestOtp.expires_at) < new Date()) {
      await supabase.from("otp_codes").update({ used: true }).eq("id", latestOtp.id);
      return NextResponse.json(
        { error: "Kode OTP telah kedaluwarsa. Silakan minta kode baru." },
        { status: 400 }
      );
    }

    if (latestOtp.attempts >= 5) {
      await supabase.from("otp_codes").update({ used: true }).eq("id", latestOtp.id);
      return NextResponse.json(
        { error: "Terlalu banyak percobaan salah. Silakan minta kode OTP baru." },
        { status: 429 }
      );
    }

    const expectedHash = hashOtp(email, code);
    if (latestOtp.code_hash !== expectedHash) {
      await supabase
        .from("otp_codes")
        .update({ attempts: latestOtp.attempts + 1 })
        .eq("id", latestOtp.id);
      return NextResponse.json(
        { error: "Kode OTP salah. Silakan periksa kembali." },
        { status: 401 }
      );
    }

    await supabase.from("otp_codes").update({ used: true }).eq("id", latestOtp.id);

    const { data: existingUser } = await supabase
      .from("users")
      .select("id, email, username, name, public_key, pin_hash")
      .eq("email", email)
      .maybeSingle();

    let userRow = existingUser;
    const nowIso = new Date().toISOString();

    if (existingUser) {
      const updatePayload: Record<string, unknown> = { updated_at: nowIso };
      if (nameInput) updatePayload.name = nameInput;
      if (publicKey) updatePayload.public_key = publicKey;

      const { data: updated, error: updErr } = await supabase
        .from("users")
        .update(updatePayload)
        .eq("id", existingUser.id)
        .select("id, email, username, name, public_key, pin_hash")
        .single();
      if (updErr) throw updErr;
      userRow = updated;
    } else {
      const defaultName = nameInput || email.split("@")[0];
      const { data: created, error: crErr } = await supabase
        .from("users")
        .insert({
          email,
          name: defaultName,
          public_key: publicKey ?? null,
          updated_at: nowIso,
        })
        .select("id, email, username, name, public_key, pin_hash")
        .single();
      if (crErr) throw crErr;
      userRow = created;
    }

    const user = {
      id: userRow!.id as string,
      email: userRow!.email as string,
      username: (userRow!.username as string | null) ?? null,
      name: userRow!.name as string,
      publicKey: (userRow!.public_key as string | null) ?? null,
      hasPin: Boolean(userRow!.pin_hash),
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
    console.error("verify-otp error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat verifikasi OTP." },
      { status: 500 }
    );
  }
}
