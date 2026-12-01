import { NextResponse } from "next/server";
import { z } from "zod";
import { sesionIa } from "@/lib/centro/ia/sesion";
import { aprobar, deshacer, rechazar } from "@/lib/centro/ia/acciones";

/** Los botones de una acción de la IA: Deshacer, Hazlo, No. Sin modelo. */
export const dynamic = "force-dynamic";

const Entrada = z.object({ id: z.string().uuid(), op: z.enum(["deshacer", "aprobar", "rechazar"]) });

export async function POST(req: Request) {
  const s = await sesionIa();
  if ("status" in s) return NextResponse.json({ ok: false }, { status: s.status });
  const e = Entrada.safeParse(await req.json().catch(() => null));
  if (!e.success) return NextResponse.json({ ok: false, reason: "Entrada inválida." }, { status: 400 });
  const f = e.data.op === "deshacer" ? deshacer : e.data.op === "aprobar" ? aprobar : rechazar;
  const r = await f(s.db, s.userId, e.data.id);
  return NextResponse.json(r, { status: r.ok ? 200 : 409 });
}
