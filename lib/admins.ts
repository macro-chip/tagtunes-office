import { supabaseAdmin } from "@/lib/supabase";

// Slack ids from the SLACK_ADMIN_IDS setting. They are permanent: the site can't remove them.
export function envAdminIds(): string[] {
  return (process.env.SLACK_ADMIN_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

// Every Slack admin: the permanent ones plus anyone the host added on the site.
export async function getAdminIds(): Promise<Set<string>> {
  const { data } = await supabaseAdmin.from("admins").select("user_id");
  const fromDb = (data ?? []).map((r) => r.user_id.replace(/^slack:/, ""));
  return new Set([...envAdminIds(), ...fromDb]);
}
