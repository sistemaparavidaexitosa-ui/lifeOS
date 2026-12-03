import { NextResponse } from "next/server";
import { hiloDelCentro } from "@/lib/centro/inicio";

/** El hilo del Centro y las tarjetas fijadas (spec 2026-11-30). Abrirlo marca leído lo del coach. */
export const dynamic = "force-dynamic";

export async function GET() {
  const r = await hiloDelCentro();
  if (!r) return NextResponse.json({ ok: false }, { status: 500 });
  if ("status" in r) return NextResponse.json({ ok: false }, { status: r.status });
  return NextResponse.json({ ok: true, ...r });
}
