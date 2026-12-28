import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import { burnRoomMessages } from "@/lib/cleanup";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ roomId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { roomId } = await context.params;
  const supabase = getSupabase();

  const { data: membership } = await supabase
    .from("room_members")
    .select("id")
    .eq("room_id", roomId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await burnRoomMessages(roomId);
  return NextResponse.json({ ok: true });
}
