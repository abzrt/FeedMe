import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const USERNAME_REGEX = /^[a-z0-9._]{3,24}$/;

export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json({ user });
}

export async function PATCH(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const data: { publicKey?: string; name?: string; username?: string } = {};

    if (typeof body?.publicKey === "string" && body.publicKey.length > 0) {
      data.publicKey = body.publicKey;
    }
    if (typeof body?.name === "string" && body.name.trim().length > 0) {
      data.name = body.name.trim().slice(0, 50);
    }
    if (typeof body?.username === "string") {
      const normalized = body.username.trim().toLowerCase().replace(/^@+/, "");
      if (!USERNAME_REGEX.test(normalized)) {
        return NextResponse.json(
          {
            error:
              "Username wajib 3–24 karakter (huruf kecil, angka, titik, atau underscore).",
          },
          { status: 400 }
        );
      }

      const existing = await prisma.user.findUnique({
        where: { username: normalized },
        select: { id: true },
      });

      if (existing && existing.id !== user.id) {
        return NextResponse.json(
          { error: `Username @${normalized} sudah dipakai orang lain.` },
          { status: 409 }
        );
      }

      data.username = normalized;
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data,
      select: {
        id: true,
        email: true,
        username: true,
        name: true,
        publicKey: true,
      },
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    console.error("PATCH /api/auth/me error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui profil." },
      { status: 500 }
    );
  }
}
