import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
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

    const latestOtp = await prisma.otpCode.findFirst({
      where: {
        email,
        used: false,
      },
      orderBy: { createdAt: "desc" },
    });

    if (!latestOtp) {
      return NextResponse.json(
        { error: "Kode OTP tidak ditemukan. Silakan minta kode baru." },
        { status: 400 }
      );
    }

    if (latestOtp.expiresAt < new Date()) {
      await prisma.otpCode.update({
        where: { id: latestOtp.id },
        data: { used: true },
      });
      return NextResponse.json(
        { error: "Kode OTP telah kedaluwarsa. Silakan minta kode baru." },
        { status: 400 }
      );
    }

    if (latestOtp.attempts >= 5) {
      await prisma.otpCode.update({
        where: { id: latestOtp.id },
        data: { used: true },
      });
      return NextResponse.json(
        { error: "Terlalu banyak percobaan salah. Silakan minta kode OTP baru." },
        { status: 429 }
      );
    }

    const expectedHash = hashOtp(email, code);
    if (latestOtp.codeHash !== expectedHash) {
      await prisma.otpCode.update({
        where: { id: latestOtp.id },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json(
        { error: "Kode OTP salah. Silakan periksa kembali." },
        { status: 401 }
      );
    }

    await prisma.otpCode.update({
      where: { id: latestOtp.id },
      data: { used: true },
    });

    const defaultName = nameInput || email.split("@")[0];

    const user = await prisma.user.upsert({
      where: { email },
      update: {
        ...(nameInput ? { name: nameInput } : {}),
        ...(publicKey ? { publicKey } : {}),
      },
      create: {
        email,
        name: defaultName,
        publicKey: publicKey ?? null,
      },
      select: {
        id: true,
        email: true,
        username: true,
        name: true,
        publicKey: true,
      },
    });

    const token = await createSessionToken({ userId: user.id, email: user.email });

    const response = NextResponse.json({ ok: true, user });
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 hari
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
