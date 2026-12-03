import { NextResponse } from "next/server";
import { z } from "zod";
import { sesionIa } from "@/lib/centro/ia/sesion";
import { quitarTarjeta } from "@/lib/centro/ia/tarjetas";

/** Quitar una tarjeta fijada a mano. */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await sesionIa();
  if ("status" in s) return NextResponse.json({ ok: false }, { status: s.status });
  const e = z.object({ id: z.string().uuid() }).safeParse(await req.json().catch(() => null));
  if (!e.success) return NextResponse.json({ ok: false, reason: "Entrada inválida." }, { status: 400 });
  return NextResponse.json(await quitarTarjeta(s.db, s.userId, e.data.id));
}
