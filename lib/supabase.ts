import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export const supabase = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_KEY!,
);

type OutageRow = Database["public"]["Tables"]["outages"]["Row"];

/** Solo las columnas que muestra la interfaz (la consulta pide exactamente estas). */
export const OUTAGE_COLUMNS =
  "id,user_id,service,status,lat,lng,place_label,note,photo_path,confirm_count,created_at,restored_at,is_demo" as const;
export type Outage = Pick<
  OutageRow,
  | "id" | "user_id" | "service" | "status" | "lat" | "lng" | "place_label" | "note"
  | "photo_path" | "confirm_count" | "created_at" | "restored_at" | "is_demo"
>;

/** Inicia sesión anónima solo si aún no hay sesión. Se llama antes de reportar o votar. */
export async function ensureSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  const { data: signed, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  return signed.session!;
}
