import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

/**
 * Mencari pengguna lain berdasarkan @username (tidak pernah mengekspos email).
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const raw = (searchParams.get("q") || "").trim().toLowerCase().replace(/^@+/, "");

  if (raw.length < 2) {
    return NextResponse.json({ users: [] });
  }

  const users = await prisma.user.findMany({
    where: {
      id: { not: user.id },
      username: {
        not: null,
        contains: raw,
      },
    },
    select: {
      id: true,
      username: true,
      name: true,
    },
    take: 10,
    orderBy: { username: "asc" },
  });

  return NextResponse.json({ users });
}
