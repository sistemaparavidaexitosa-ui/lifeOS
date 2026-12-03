import { NextResponse } from "next/server";
import { flagsDelRuntime } from "@/config/env";
import { getSessionUser } from "@/lib/data/session";
import { cargarInicioCentro } from "@/lib/centro/inicio";

/**
 * Todo lo que el Centro-agente necesita para pintarse, en UN viaje (D-211):
 * «Hoy», los chips y el hilo de la IA. Solo se usa cuando el Centro se abre
 * con el botón; al abrir la app, el layout lo trae ya pintado.
 */
export const dynamic = "force-dynamic";
// «Hoy» puede pensar sugerencias; el plazo propio es 2,5 s, esto es el techo.
export const maxDuration = 60;

export async function GET() {
  if (!flagsDelRuntime().runtime) return NextResponse.json({ ok: false, reason: "No encontrado." }, { status: 404 });
  if (!(await getSessionUser())) return NextResponse.json({ ok: false, reason: "Sin sesión." }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await cargarInicioCentro()) });
}
