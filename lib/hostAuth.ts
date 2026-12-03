import type { Session } from "next-auth";
import { supabaseAdmin } from "@/lib/supabase";

// True only for the Spotify account that hosts the office room.
export async function isOfficeHost(session: Session | null): Promise<boolean> {
  const spotifyId = session?.user?.spotifyId;
  if (!spotifyId) return false;
  const code = process.env.OFFICE_ROOM_CODE?.trim().toUpperCase();
  if (!code) return true;
  const { data: room } = await supabaseAdmin.from("rooms").select("host_id").eq("id", code).maybeSingle();
  return !room || room.host_id === spotifyId;
}
