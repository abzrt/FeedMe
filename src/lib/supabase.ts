import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cachedClient: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;
  const serverSecret = process.env.FEEDME_DB_SECRET || "";

  if (!url || !key) {
    throw new Error("SUPABASE_URL dan SUPABASE_KEY belum dikonfigurasi.");
  }

  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        "x-feedme-server-secret": serverSecret,
      },
    },
  });

  return cachedClient;
}
