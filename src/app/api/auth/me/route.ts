import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json({ user });
}

export async function PATCH(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const data: { publicKey?: string; name?: string } = {};

  if (typeof body?.publicKey === "string" && body.publicKey.length > 0) {
    data.publicKey = body.publicKey;
  }
  if (typeof body?.name === "string" && body.name.trim().length > 0) {
    data.name = body.name.trim().slice(0, 50);
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data,
    select: {
      id: true,
      email: true,
      name: true,
      publicKey: true,
    },
  });

  return NextResponse.json({ user: updated });
}
