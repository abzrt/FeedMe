import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";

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

  const supabase = getSupabase();
  const { data: users } = await supabase
    .from("users")
    .select("id, username, name")
    .neq("id", user.id)
    .not("username", "is", null)
    .ilike("username", `%${raw}%`)
    .order("username", { ascending: true })
    .limit(10);

  return NextResponse.json({ users: users || [] });
}
