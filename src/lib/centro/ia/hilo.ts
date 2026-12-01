// src/lib/centro/ia/hilo.ts
// El hilo único del Centro, guardado en el servidor (spec §10.7). SERVIDOR.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnySection } from "@/lib/domain/centro/runtime/types.ts";
import { accionesDeMensajes, type AccionPublica } from "./acciones";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", any>;

export type TipoMensaje = "chat" | "coach" | "desarrollador";

export interface MensajeDelHilo {
  id: string;
  rol: "persona" | "agente";
  tipo: TipoMensaje;
  texto: string;
  secciones: AnySection[];
  acciones: AccionPublica[];
  propuestas: { id: string; titulo: string; detalle: string; tipo: string }[];
  creado: string;
  leido: boolean;
}

/** Cuántos mensajes viajan al modelo como historia. */
export const MENSAJES_AL_MODELO = 20;

interface FilaMensaje {
  id: string;
  role: "user" | "assistant";
  kind: TipoMensaje;
  content: string;
  secciones: AnySection[] | null;
  created_at: string;
  leido_at: string | null;
}

export async function cargarHilo(db: Db, userId: string, limite = 40): Promise<MensajeDelHilo[]> {
  const { data } = await db
    .from("ai_chat_messages")
    .select("id, role, kind, content, secciones, created_at, leido_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limite);
  const filas = ((data ?? []) as FilaMensaje[]).reverse();
  const ids = filas.map((f) => f.id);
  const [acciones, { data: propuestas }] = await Promise.all([
    accionesDeMensajes(db, userId, ids),
    ids.length
      ? db.from("coach_proposals").select("id, message_id, titulo, detalle, tipo").eq("status", "pending").in("message_id", ids)
      : Promise.resolve({ data: [] as { id: string; message_id: string; titulo: string; detalle: string; tipo: string }[] })
  ]);
  const porMensaje = new Map<string, MensajeDelHilo["propuestas"]>();
  for (const p of (propuestas ?? []) as { id: string; message_id: string; titulo: string; detalle: string; tipo: string }[]) {
    const l = porMensaje.get(p.message_id) ?? [];
    l.push({ id: p.id, titulo: p.titulo, detalle: p.detalle, tipo: p.tipo });
    porMensaje.set(p.message_id, l);
  }
  return filas.map((f) => ({
    id: f.id,
    rol: f.role === "user" ? "persona" : "agente",
    tipo: f.kind ?? "chat",
    texto: f.content,
    secciones: Array.isArray(f.secciones) ? f.secciones : [],
    acciones: acciones.get(f.id) ?? [],
    propuestas: porMensaje.get(f.id) ?? [],
    creado: f.created_at,
    leido: !!f.leido_at || f.role === "user"
  }));
}

export async function guardarMensaje(
  db: Db,
  m: { id?: string; userId: string; rol: "persona" | "agente"; tipo?: TipoMensaje; texto: string; secciones?: AnySection[] }
): Promise<string | null> {
  const { data, error } = await db
    .from("ai_chat_messages")
    .insert({
      ...(m.id ? { id: m.id } : {}),
      user_id: m.userId,
      role: m.rol === "persona" ? "user" : "assistant",
      kind: m.tipo ?? "chat",
      content: m.texto.slice(0, 20_000),
      secciones: m.secciones ?? [],
      // Lo que la persona escribe o ve en el momento ya está leído.
      leido_at: new Date().toISOString()
    })
    .select("id")
    .single();
  if (error) console.warn("[centro-ia] no se pudo guardar el mensaje:", error.message);
  return (data?.id as string | undefined) ?? null;
}

export async function marcarLeidos(db: Db, userId: string): Promise<void> {
  await db.from("ai_chat_messages").update({ leido_at: new Date().toISOString() }).eq("user_id", userId).is("leido_at", null);
}

/** La historia para el modelo: texto, con las acciones dichas en una línea. */
export function historiaParaModelo(hilo: MensajeDelHilo[]): { role: "user" | "assistant"; content: string }[] {
  return hilo.slice(-MENSAJES_AL_MODELO).map((m) => {
    if (m.rol === "persona") return { role: "user" as const, content: m.texto };
    const etiqueta = m.tipo === "coach" ? "[Mensaje que escribiste como coach] " : m.tipo === "desarrollador" ? "[Nota para el desarrollador] " : "";
    const acciones = m.acciones.length ? `\n(Acciones: ${m.acciones.map((a) => `${a.resumen} [${a.estado}, id ${a.id}]`).join("; ")})` : "";
    const propuestas = m.propuestas.length ? `\n(Propuestas pendientes: ${m.propuestas.map((p) => p.titulo).join("; ")})` : "";
    return { role: "assistant" as const, content: `${etiqueta}${m.texto}${acciones}${propuestas}` };
  });
}
