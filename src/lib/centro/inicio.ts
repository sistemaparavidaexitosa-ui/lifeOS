// src/lib/centro/inicio.ts
// TODO lo que el Centro necesita para pintarse, en UN viaje (D-211). SERVIDOR.
//
// Antes eran tres `fetch` desde el teléfono, después de hidratar: «Hoy»
// (`/api/centro`), los chips (`/api/centro/chips`) y el hilo de la IA
// (`/api/centro/hilo`). Tres viajes más la hidratación = la persona veía el
// Centro vacío, un esqueleto, y luego el contenido. Ahora el layout llama a
// `cargarInicioCentro()` en el servidor y el Centro llega YA pintado en el
// primer HTML; si se abre más tarde con el botón, es un solo `fetch` a
// `/api/centro/inicio`. Las rutas viejas siguen existiendo y llaman a las
// mismas funciones de aquí.
import "server-only";
import { after } from "next/server";
import { flagsDelRuntime } from "@/config/env";
import { loadRitualGate, loadRitualContent } from "@/lib/data/ritual";
import { sugerenciasDelCentro } from "@/lib/centro/sugerencias";
import { costumbreDeAhora } from "@/lib/comando/costumbre";
import { getUserTimeZone } from "@/lib/data/profile";
import { getSessionUser } from "@/lib/data/session";
import { createClient } from "@/lib/supabase/server";
import { todayLocal } from "@/lib/data/dates";
import { addDaysISO, hourInTimeZone } from "@/lib/domain/datetime.ts";
import { franjaDeHoy } from "@/lib/domain/centro/franja.ts";
import { armarPantalla } from "@/lib/centro/runtime/pantalla";
import { respuestaDelCentro } from "@/lib/domain/centro/runtime/respuesta.ts";
import { elegirChips } from "@/lib/domain/centro/agente/chips.ts";
import { allowedDomains } from "@/lib/insights/context";
import { sesionIa } from "@/lib/centro/ia/sesion";
import { cargarHilo, marcarLeidos, type MensajeDelHilo } from "@/lib/centro/ia/hilo";
import { tarjetasHidratadas } from "@/lib/centro/ia/tarjetas";
import { tablasBloqueadas } from "@/lib/centro/ia/turno";
import type { Domain } from "@/lib/domain/insights/types.ts";
import type { AnySection, Intent, Screen } from "@/lib/domain/centro/runtime/types.ts";

const VACIO = { sugerencias: [] as Awaited<ReturnType<typeof sugerenciasDelCentro>>["sugerencias"], resumen: "" };

/**
 * Las sugerencias pueden llamar al modelo cuando empieza franja nueva, y eso
 * cuesta segundos. El Centro NO las espera más de esto: si no llegan, se pinta
 * sin el resumen y la promesa sigue viva con `after()` — la franja ya quedó
 * reservada dentro de `sugerenciasDelCentro`, así que cortarla a medias
 * perdería las sugerencias de toda la franja.
 */
const PLAZO_SUGERENCIAS_MS = 2500;

function conPlazo<T>(promesa: Promise<T>, ms: number, enPlazoAgotado: T): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const plazo = new Promise<T>((resolve) => {
    reloj = setTimeout(() => {
      // Que termine igual, después de la respuesta.
      try {
        after(() => promesa.then(() => undefined, () => undefined));
      } catch {
        // Fuera de una petición (pruebas) `after` lanza: no hay nada que alargar.
      }
      resolve(enPlazoAgotado);
    }, ms);
  });
  return Promise.race([promesa, plazo]).finally(() => clearTimeout(reloj));
}

/** El cuerpo de `/api/centro` (D-166/D-188). `null` = sin sesión o sin contenido. */
export async function datosDelCentro(opciones: { plazoSugerenciasMs?: number } = {}) {
  const puerta = await loadRitualGate();
  if (!puerta) return { estado: 401 as const };

  const timeZone = await getUserTimeZone();
  const franja = franjaDeHoy(hourInTimeZone(timeZone));
  const pensando = sugerenciasDelCentro().catch(() => VACIO);
  const [contenido, pensado, costumbre] = await Promise.all([
    loadRitualContent(puerta),
    opciones.plazoSugerenciasMs ? conPlazo(pensando, opciones.plazoSugerenciasMs, VACIO) : pensando,
    costumbreDeAhora(franja).catch(() => null)
  ]);
  if (!contenido) return { estado: 503 as const };

  const flags = flagsDelRuntime();
  const intent: Intent = { kind: "hoy" };
  const screen: Screen | null = flags.runtime
    ? await armarPantalla(intent, { puerta, contenido, resumen: pensado.resumen, flags }).catch((e: unknown) => {
        console.warn("[centro-runtime] no se pudo armar la pantalla", e);
        return null;
      })
    : null;

  return {
    estado: 200 as const,
    cuerpo: respuestaDelCentro({ contenido, sugerencias: pensado.sugerencias, resumen: pensado.resumen, costumbre }, flags, screen),
    screen
  };
}

export interface Chip {
  id: string;
  texto: string;
}

/** Los chips de capacidades (D-204). Un extra: si algo falla, lista vacía. */
export async function chipsDelCentro(): Promise<Chip[]> {
  const user = await getSessionUser();
  if (!user) return [];
  try {
    const supabase = await createClient();
    const zona = await getUserTimeZone();
    const hoy = todayLocal(zona);
    const [{ data: perfil }, { data: clics }] = await Promise.all([
      supabase.from("profiles").select("ai_domains").eq("user_id", user.id).single(),
      supabase
        .from("audit_log")
        .select("meta")
        .eq("user_id", user.id)
        .eq("action", "ai.centro_chip")
        .gte("created_at", `${addDaysISO(hoy, -30)}T00:00:00Z`)
        .order("created_at", { ascending: false })
        .limit(500)
    ]);
    const activos = (perfil?.ai_domains ?? []) as Domain[];
    const dominios = allowedDomains("global").filter((d) => activos.includes(d));
    const usos: Record<string, number> = {};
    for (const c of clics ?? []) {
      const id = (c.meta as { id?: unknown } | null)?.id;
      if (typeof id === "string") usos[id] = (usos[id] ?? 0) + 1;
    }
    return elegirChips({ dominios, franja: franjaDeHoy(hourInTimeZone(zona)), usos });
  } catch (e) {
    console.warn("[centro-agente] chips:", e);
    return [];
  }
}

export interface HiloDelCentro {
  hilo: MensajeDelHilo[];
  tarjetas: AnySection[];
}

/** El hilo guardado y las tarjetas fijadas (spec 2026-11-30). `null` = la IA está apagada. Marca leído. */
export async function hiloDelCentro(): Promise<HiloDelCentro | null | { status: 401 | 404 }> {
  const s = await sesionIa();
  if ("status" in s) return s;
  const { data: perfil } = await s.db.from("profiles").select("ai_domains").eq("user_id", s.userId).maybeSingle();
  const habilitados = ((perfil?.ai_domains ?? []) as Domain[]).filter((d) => allowedDomains("global").includes(d));
  const [hilo, tarjetas] = await Promise.all([cargarHilo(s.db, s.userId, 40), tarjetasHidratadas(s.db, s.userId, tablasBloqueadas(habilitados))]);
  await marcarLeidos(s.db, s.userId);
  return { hilo, tarjetas };
}

/** Lo que recibe `CentroAgente` para pintarse sin pedir nada. Serializable. */
export interface InicioCentro {
  /** «Hoy». `null` = no se pudo preparar; el Centro lo dice en una línea. */
  screen: Screen | null;
  chips: Chip[];
  /** `null` = la IA de DeepSeek está apagada: el hilo vive solo en el cliente. */
  ia: HiloDelCentro | null;
}

/** Las tres cosas EN PARALELO. Ninguna tumba a las otras. */
export async function cargarInicioCentro(): Promise<InicioCentro> {
  const [hoy, chips, ia] = await Promise.all([
    datosDelCentro({ plazoSugerenciasMs: PLAZO_SUGERENCIAS_MS }).catch((e: unknown) => {
      console.warn("[centro] «Hoy» falló:", e);
      return null;
    }),
    chipsDelCentro(),
    hiloDelCentro().catch(() => null)
  ]);
  return {
    screen: hoy && hoy.estado === 200 ? hoy.screen : null,
    chips,
    ia: ia && !("status" in ia) ? ia : null
  };
}
