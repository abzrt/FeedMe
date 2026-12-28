import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";

function generateInviteCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

interface RawRoomRow {
  id: string;
  invite_code: string;
  default_ttl: number;
  created_at: string;
  updated_at: string;
  members: Array<{
    id: string;
    room_id: string;
    user_id: string;
    user: {
      id: string;
      username: string | null;
      name: string;
      public_key: string | null;
    } | null;
  }>;
  messages: Array<{
    id: string;
    type: string;
    created_at: string;
    sender_id: string;
  }>;
}

function formatRoom(r: RawRoomRow) {
  const sortedMsgs = [...(r.messages || [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  return {
    id: r.id,
    inviteCode: r.invite_code,
    defaultTtl: r.default_ttl,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    members: (r.members || [])
      .filter((m) => m.user)
      .map((m) => ({
        id: m.id,
        roomId: m.room_id,
        userId: m.user_id,
        user: {
          id: m.user!.id,
          username: m.user!.username ?? null,
          name: m.user!.name,
          publicKey: m.user!.public_key ?? null,
        },
      })),
    messages: sortedMsgs.slice(0, 1).map((m) => ({
      id: m.id,
      type: m.type,
      createdAt: m.created_at,
      senderId: m.sender_id,
    })),
  };
}

async function fetchRoomById(roomId: string) {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("rooms")
    .select(
      `id, invite_code, default_ttl, created_at, updated_at,
       members:room_members(id, room_id, user_id, user:users(id, username, name, public_key)),
       messages(id, type, created_at, sender_id)`
    )
    .eq("id", roomId)
    .single();
  return data ? formatRoom(data as unknown as RawRoomRow) : null;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabase();
  const { data: memberships } = await supabase
    .from("room_members")
    .select("room_id")
    .eq("user_id", user.id);

  const roomIds = (memberships || []).map((m) => m.room_id);
  if (roomIds.length === 0) {
    return NextResponse.json({ rooms: [] });
  }

  const { data: rooms } = await supabase
    .from("rooms")
    .select(
      `id, invite_code, default_ttl, created_at, updated_at,
       members:room_members(id, room_id, user_id, user:users(id, username, name, public_key)),
       messages(id, type, created_at, sender_id)`
    )
    .in("id", roomIds)
    .order("updated_at", { ascending: false });

  return NextResponse.json({
    rooms: (rooms || []).map((r) => formatRoom(r as unknown as RawRoomRow)),
  });
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!user.username) {
    return NextResponse.json(
      { error: "Anda wajib mengatur username terlebih dahulu sebelum memulai chat." },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();
    const mode = String(body?.mode || "username");
    const supabase = getSupabase();

    // 1. Mulai chat 1-on-1 berdasarkan @username lawan bicara
    if (mode === "username") {
      const peerUsername = String(body?.peerUsername || "")
        .trim()
        .toLowerCase()
        .replace(/^@+/, "");

      if (!peerUsername) {
        return NextResponse.json(
          { error: "Masukkan username lawan bicara." },
          { status: 400 }
        );
      }
      if (peerUsername === user.username) {
        return NextResponse.json(
          { error: "Tidak dapat membuat ruang chat dengan username sendiri." },
          { status: 400 }
        );
      }

      const { data: peer } = await supabase
        .from("users")
        .select("id")
        .eq("username", peerUsername)
        .maybeSingle();

      if (!peer) {
        return NextResponse.json(
          {
            error: `Username @${peerUsername} tidak ditemukan. Pastikan lawan bicara sudah mengatur username-nya di FeedMe.`,
          },
          { status: 404 }
        );
      }

      // Cek apakah room 1-on-1 antara keduanya sudah ada
      const { data: myRooms } = await supabase
        .from("room_members")
        .select("room_id")
        .eq("user_id", user.id);

      const myRoomIds = (myRooms || []).map((r) => r.room_id);
      if (myRoomIds.length > 0) {
        const { data: shared } = await supabase
          .from("room_members")
          .select("room_id")
          .eq("user_id", peer.id)
          .in("room_id", myRoomIds);

        if (shared && shared.length > 0) {
          const existing = await fetchRoomById(shared[0].room_id);
          if (existing && existing.members.length === 2) {
            return NextResponse.json({ room: existing, created: false });
          }
        }
      }

      const { data: newRoom, error: roomErr } = await supabase
        .from("rooms")
        .insert({ invite_code: generateInviteCode() })
        .select("id")
        .single();
      if (roomErr || !newRoom) throw roomErr;

      const { error: memErr } = await supabase.from("room_members").insert([
        { room_id: newRoom.id, user_id: user.id },
        { room_id: newRoom.id, user_id: peer.id },
      ]);
      if (memErr) throw memErr;

      const room = await fetchRoomById(newRoom.id);
      return NextResponse.json({ room, created: true });
    }

    // 2. Buat room baru dengan kode undangan rahasia
    if (mode === "invite") {
      const { data: newRoom, error: roomErr } = await supabase
        .from("rooms")
        .insert({ invite_code: generateInviteCode() })
        .select("id")
        .single();
      if (roomErr || !newRoom) throw roomErr;

      await supabase
        .from("room_members")
        .insert({ room_id: newRoom.id, user_id: user.id });

      const room = await fetchRoomById(newRoom.id);
      return NextResponse.json({ room, created: true });
    }

    // 3. Gabung ke room rahasia menggunakan kode undangan
    if (mode === "join") {
      const inviteCode = String(body?.inviteCode || "").trim().toUpperCase();
      if (!inviteCode) {
        return NextResponse.json(
          { error: "Masukkan kode undangan rahasia." },
          { status: 400 }
        );
      }

      const { data: targetRoom } = await supabase
        .from("rooms")
        .select("id, members:room_members(user_id)")
        .eq("invite_code", inviteCode)
        .maybeSingle();

      if (!targetRoom) {
        return NextResponse.json(
          { error: "Kode undangan tidak ditemukan atau tidak valid." },
          { status: 404 }
        );
      }

      const members = (targetRoom.members || []) as Array<{ user_id: string }>;
      const alreadyMember = members.some((m) => m.user_id === user.id);
      if (!alreadyMember && members.length >= 2) {
        return NextResponse.json(
          { error: "Ruang rahasia 1-on-1 ini sudah penuh (maksimal 2 orang)." },
          { status: 403 }
        );
      }

      if (!alreadyMember) {
        await supabase.from("room_members").insert({
          room_id: targetRoom.id,
          user_id: user.id,
        });
      }

      const updatedRoom = await fetchRoomById(targetRoom.id);
      return NextResponse.json({ room: updatedRoom, joined: !alreadyMember });
    }

    return NextResponse.json({ error: "Mode tidak dikenali." }, { status: 400 });
  } catch (err) {
    console.error("POST /api/rooms error:", err);
    return NextResponse.json(
      { error: "Gagal memproses ruang chat rahasia." },
      { status: 500 }
    );
  }
}
