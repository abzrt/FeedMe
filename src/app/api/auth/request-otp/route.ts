import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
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

    // Rate-limit ringan: cegah spam OTP kurang dari 20 detik
    const recentOtp = await prisma.otpCode.findFirst({
      where: {
        email,
        createdAt: { gte: new Date(Date.now() - 20_000) },
      },
      orderBy: { createdAt: "desc" },
    });

    if (recentOtp) {
      return NextResponse.json(
        { error: "Tunggu beberapa detik sebelum meminta kode OTP baru." },
        { status: 429 }
      );
    }

    // Nonaktifkan OTP lama yang belum dipakai untuk email ini
    await prisma.otpCode.updateMany({
      where: { email, used: false },
      data: { used: true },
    });

    const code = generateOtpCode();
    const codeHash = hashOtp(email, code);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 menit

    await prisma.otpCode.create({
      data: {
        email,
        codeHash,
        expiresAt,
      },
    });

    const sendResult = await sendOtpEmail(email, code);

    return NextResponse.json({
      ok: true,
      deliveredVia: sendResult.deliveredVia,
      // Hanya dikembalikan saat development lokal tanpa SMTP/Resend agar mudah diuji
      devCode: sendResult.devCode,
      message:
        sendResult.deliveredVia === "console"
          ? "Kode OTP dibuat (mode dev lokal — cek terminal server atau kotak info)."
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
