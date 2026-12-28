import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ roomId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { roomId } = await context.params;
  const supabase = getSupabase();

  const { data: member } = await supabase
    .from("room_members")
    .select("id")
    .eq("room_id", roomId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!member) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const safeTtl = Math.max(0, Math.min(86400, Number(body?.defaultTtl) || 0));

  await supabase
    .from("rooms")
    .update({ default_ttl: safeTtl, updated_at: new Date().toISOString() })
    .eq("id", roomId);

  return NextResponse.json({ ok: true, defaultTtl: safeTtl });
}
