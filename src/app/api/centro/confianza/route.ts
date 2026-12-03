import { NextResponse } from "next/server";
import { z } from "zod";
import { sesionIa } from "@/lib/centro/ia/sesion";
import { historial, quitarConfianza, tiposDeConfianza } from "@/lib/centro/ia/acciones";

/** El historial de acciones de la IA y qué tipos ya hace sola (B → A). */
export const dynamic = "force-dynamic";

export async function GET() {
  const s = await sesionIa();
  if ("status" in s) return NextResponse.json({ ok: false }, { status: s.status });
  const [acciones, confianza] = await Promise.all([historial(s.db, s.userId, 60), tiposDeConfianza(s.db, s.userId)]);
  return NextResponse.json({ ok: true, acciones, confianza });
}

export async function POST(req: Request) {
  const s = await sesionIa();
  if ("status" in s) return NextResponse.json({ ok: false }, { status: s.status });
  const e = z.object({ tipo: z.string().min(3).max(80) }).safeParse(await req.json().catch(() => null));
  if (!e.success) return NextResponse.json({ ok: false, reason: "Entrada inválida." }, { status: 400 });
  await quitarConfianza(s.db, s.userId, e.data.tipo);
  return NextResponse.json({ ok: true });
}
