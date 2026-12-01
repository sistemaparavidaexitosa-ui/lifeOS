// src/lib/centro/ia/sesion.ts
// Lo común de las rutas de la IA del Centro. SERVIDOR.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { iaDeepSeek, flagsDelRuntime } from "@/config/env";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/data/session";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = SupabaseClient<any, "public", any>;

/** `null` = la ruta no existe (404) o no hay sesión (401). */
export async function sesionIa(): Promise<{ db: Db; userId: string; email: string | null } | { status: 401 | 404 }> {
  if (!iaDeepSeek().activa || !flagsDelRuntime().runtime) return { status: 404 };
  const user = await getSessionUser();
  if (!user) return { status: 401 };
  const db = (await createClient()) as unknown as Db;
  return { db, userId: user.id, email: user.email ?? null };
}
