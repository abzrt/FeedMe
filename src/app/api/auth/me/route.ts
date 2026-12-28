import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hashPin } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";

const USERNAME_REGEX = /^[a-z0-9._]{3,24}$/;
const PIN_REGEX = /^\d{6}$/;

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
    const supabase = getSupabase();
    const data: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (typeof body?.publicKey === "string" && body.publicKey.length > 0) {
      data.public_key = body.publicKey;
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

      const { data: existing } = await supabase
        .from("users")
        .select("id")
        .eq("username", normalized)
        .maybeSingle();

      if (existing && existing.id !== user.id) {
        return NextResponse.json(
          { error: `Username @${normalized} sudah dipakai orang lain.` },
          { status: 409 }
        );
      }

      data.username = normalized;
    }
    if (typeof body?.pin === "string") {
      const cleanPin = body.pin.trim();
      if (!PIN_REGEX.test(cleanPin)) {
        return NextResponse.json(
          { error: "PIN wajib berupa 6 digit angka." },
          { status: 400 }
        );
      }
      data.pin_hash = hashPin(cleanPin);
    }

    const { data: updated, error } = await supabase
      .from("users")
      .update(data)
      .eq("id", user.id)
      .select("id, email, username, name, public_key, pin_hash")
      .single();

    if (error) throw error;

    return NextResponse.json({
      user: {
        id: updated.id,
        email: updated.email,
        username: updated.username ?? null,
        name: updated.name,
        publicKey: updated.public_key ?? null,
        hasPin: Boolean(updated.pin_hash),
      },
    });
  } catch (err) {
    console.error("PATCH /api/auth/me error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui profil." },
      { status: 500 }
    );
  }
}
