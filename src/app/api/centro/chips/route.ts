import { NextResponse } from "next/server";
import { flagsDelRuntime } from "@/config/env";
import { getSessionUser } from "@/lib/data/session";
import { chipsDelCentro } from "@/lib/centro/inicio";

/**
 * Los chips de capacidades del Centro (D-204). Sin modelo: catálogo filtrado
 * por los dominios de la persona y la franja, ordenado por lo que más pulsa.
 * Un extra: si algo falla, `chips: []` y el Centro abre igual. El cuerpo vive
 * en `src/lib/centro/inicio.ts` (D-211).
 */
export const dynamic = "force-dynamic";

export async function GET() {
  if (!flagsDelRuntime().runtime) return NextResponse.json({ ok: false, reason: "No encontrado." }, { status: 404 });
  if (!(await getSessionUser())) return NextResponse.json({ ok: false, reason: "Sin sesión." }, { status: 401 });
  return NextResponse.json({ ok: true, chips: await chipsDelCentro() });
}
