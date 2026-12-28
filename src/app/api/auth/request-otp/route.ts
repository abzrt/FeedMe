import { NextRequest, NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { generateOtpCode, hashOtp } from "@/lib/auth";
import { sendOtpEmail } from "@/lib/mailer";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = String(body?.email || "").trim().toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: "Format alamat email tidak valid." },
        { status: 400 }
      );
    }

    const supabase = getSupabase();
    const cooldownIso = new Date(Date.now() - 20_000).toISOString();

    const { data: recentOtp } = await supabase
      .from("otp_codes")
      .select("id")
      .eq("email", email)
      .gte("created_at", cooldownIso)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recentOtp) {
      return NextResponse.json(
        { error: "Tunggu beberapa detik sebelum meminta kode OTP baru." },
        { status: 429 }
      );
    }

    await supabase
      .from("otp_codes")
      .update({ used: true })
      .eq("email", email)
      .eq("used", false);

    const code = generateOtpCode();
    const codeHash = hashOtp(email, code);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    const { error: insertErr } = await supabase.from("otp_codes").insert({
      email,
      code_hash: codeHash,
      expires_at: expiresAt,
    });

    if (insertErr) {
      throw insertErr;
    }

    const sendResult = await sendOtpEmail(email, code);

    return NextResponse.json({
      ok: true,
      deliveredVia: sendResult.deliveredVia,
      devCode: sendResult.devCode,
      message:
        sendResult.deliveredVia === "console"
          ? "Kode OTP dibuat (SMTP/Resend belum diset — gunakan kode OTP di bawah)."
          : "Kode OTP 6 digit telah dikirim ke email Anda.",
    });
  } catch (err) {
    console.error("request-otp error:", err);
    return NextResponse.json(
      { error: "Gagal mengirim kode OTP. Periksa konfigurasi email atau coba lagi." },
      { status: 500 }
    );
  }
}
