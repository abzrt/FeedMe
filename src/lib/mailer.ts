import nodemailer from "nodemailer";

export interface SendOtpResult {
  deliveredVia: "resend" | "smtp" | "console";
  devCode?: string;
}

/**
 * Mengirim kode OTP 6-digit ke email pengguna.
 * Urutan prioritas:
 * 1. Resend API (jika RESEND_API_KEY diisi)
 * 2. SMTP via Nodemailer (jika SMTP_HOST & SMTP_USER diisi)
 * 3. Mode development lokal: mencetak OTP ke console server
 */
export async function sendOtpEmail(email: string, code: string): Promise<SendOtpResult> {
  const from = process.env.EMAIL_FROM || "FeedMe <no-reply@example.com>";
  const subject = `Kode Verifikasi Anda: ${code}`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 440px; margin: 0 auto; padding: 24px; background: #0f172a; color: #f8fafc; border-radius: 12px;">
      <h2 style="margin: 0 0 12px; font-size: 18px; color: #e2e8f0;">Kode Verifikasi Masuk</h2>
      <p style="margin: 0 0 20px; font-size: 14px; color: #94a3b8; line-height: 1.5;">
        Gunakan kode OTP berikut untuk melanjutkan. Kode ini hanya berlaku selama <strong>5 menit</strong> dan jangan bagikan kepada siapa pun.
      </p>
      <div style="background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 16px; text-align: center; letter-spacing: 8px; font-size: 32px; font-weight: 700; color: #38bdf8;">
        ${code}
      </div>
      <p style="margin: 20px 0 0; font-size: 12px; color: #64748b;">
        Jika Anda tidak meminta kode ini, abaikan email ini.
      </p>
    </div>
  `;

  // 1. Resend API
  if (process.env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject,
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gagal mengirim email via Resend: ${errText}`);
    }
    return { deliveredVia: "resend" };
  }

  // 2. SMTP via Nodemailer
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from,
      to: email,
      subject,
      text: `Kode verifikasi Anda adalah: ${code} (berlaku 5 menit).`,
      html,
    });
    return { deliveredVia: "smtp" };
  }

  // 3. Fallback development lokal
  console.log("\n==================================================");
  console.log(`[SECRET-CHAT DEV OTP] Email : ${email}`);
  console.log(`[SECRET-CHAT DEV OTP] Kode  : ${code}`);
  console.log("==================================================\n");

  return {
    deliveredVia: "console",
    devCode: process.env.DISABLE_DEMO_OTP !== "true" ? code : undefined,
  };
}
