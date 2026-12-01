import { NextResponse } from "next/server";
import { sesionIa } from "@/lib/centro/ia/sesion";
import { cargarHilo, marcarLeidos } from "@/lib/centro/ia/hilo";
import { tarjetasHidratadas } from "@/lib/centro/ia/tarjetas";
import { tablasBloqueadas } from "@/lib/centro/ia/turno";
import { allowedDomains } from "@/lib/insights/context";
import type { Domain } from "@/lib/domain/insights/types.ts";

/** El hilo del Centro y las tarjetas fijadas (spec 2026-11-30). Abrirlo marca leído lo del coach. */
export const dynamic = "force-dynamic";

export async function GET() {
  const s = await sesionIa();
  if ("status" in s) return NextResponse.json({ ok: false }, { status: s.status });
  const { data: perfil } = await s.db.from("profiles").select("ai_domains").eq("user_id", s.userId).maybeSingle();
  const habilitados = ((perfil?.ai_domains ?? []) as Domain[]).filter((d) => allowedDomains("global").includes(d));
  const [hilo, tarjetas] = await Promise.all([cargarHilo(s.db, s.userId, 40), tarjetasHidratadas(s.db, s.userId, tablasBloqueadas(habilitados))]);
  await marcarLeidos(s.db, s.userId);
  return NextResponse.json({ ok: true, hilo, tarjetas });
}
