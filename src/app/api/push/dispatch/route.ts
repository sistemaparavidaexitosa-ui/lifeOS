import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { secretoValido } from "@/lib/api/secreto";
import { requirePushDispatchSecret } from "@/config/env";
import { notifySystem } from "@/lib/push/notify";
import { iaDeepSeek } from "@/config/env";
import { despacharNotaDesarrollador } from "@/lib/centro/ia/desarrollador";
import { addDaysISO, DEFAULT_TIMEZONE, isValidTimeZone, timeInTimeZone, todayInTimeZone } from "@/lib/domain/datetime.ts";
import {
  recordatoriosQueTocan,
  resumenDeVencimientos,
  type ReminderPendiente,
  type TareaConVencimiento
} from "@/lib/domain/push/schedule.ts";
import { claveDelCoach, momentoQueToca, PREFS_POR_DEFECTO } from "@/lib/domain/coach/schedule.ts";
import { generarYGuardarMensajeDiario } from "@/lib/coach/daily";
import { proponerAristas } from "@/lib/coach/graph-suggestions";
import { fuentesDe } from "@/lib/coach/facts";
import { JOB_BRIEF_DEL_DIA, tocaBriefDelDia, tocaFotoDeIdentidad } from "@/lib/domain/identity/schedule.ts";
import { despertarAgente, generarManifestacion } from "@/lib/identity/manifestacion";
import { generacionesDeHoy, guardarBrief, MAX_GENERACIONES } from "@/lib/identity/guardar-brief";
import { medirDia } from "@/lib/domain/identity/estilo.ts";
import { completionRate } from "@/lib/domain/development/habit-analytics.ts";
import { loadScoreContext, scoreOf } from "@/lib/identity/score-inputs";
import { huellaDeHechos, prepararAnalisis, recomendarYGuardar } from "@/lib/insights/generar-recomendaciones";
import { debeAnalizar, JOB_INSIGHTS_HABITOS } from "@/lib/domain/insights/nightly.ts";

export const dynamic = "force-dynamic";
/** Un minuto de techo: el trabajo va por lotes y no debe acercarse al límite. */
export const maxDuration = 60;

/**
 * EL RELOJ. Lo llama pg_cron cada cinco minutos (migración 0051).
 *
 * Corre SIN SESIÓN —quien invoca es la base de datos, no un navegador—, así
 * que lo único que lo protege es `PUSH_DISPATCH_SECRET`. Por eso el middleware
 * lo deja pasar explícitamente, junto a /api/health.
 *
 * Hace cuatro cosas, todas idempotentes gracias al UNIQUE de `dedupe_key`:
 *   1. recordatorios cuya hora ya pasó,
 *   2. el resumen diario de vencimientos, a la hora local de cada quien,
 *   3. los dos mensajes del coach de vida, también a su hora local (0053),
 *   4. la foto nocturna del Identity Score, sin modelo (0064),
 *   5. los insights nocturnos de hábitos, con modelo y una vez por noche (0066),
 *   6. reintentar los avisos que se quedaron sin salir.
 *
 * Nunca lanza hacia fuera: devuelve el recuento de lo que hizo. Si un usuario
 * falla, los demás siguen — un perfil con la zona horaria rota no puede dejar
 * al resto sin avisos.
 */

/** Tope por pasada. Con cinco minutos entre ejecuciones, sobra. */
const LOTE = 200;
/** Más allá de esto, la suscripción no es que esté ocupada: es que no funciona. */
const MAX_INTENTOS = 3;

export async function POST(request: Request) {
  let esperado: string;
  try {
    esperado = requirePushDispatchSecret();
  } catch {
    // Sin secreto configurado la ruta no existe a efectos prácticos. 503 y no
    // 500: no está rota, está apagada.
    return NextResponse.json({ ok: false, reason: "Despachador no configurado" }, { status: 503 });
  }

  if (!secretoValido(request.headers.get("x-push-secret"), esperado)) {
    return NextResponse.json({ ok: false, reason: "No autorizado" }, { status: 401 });
  }

  // Se mide desde aquí, no desde que Vercel recibió la petición: es el reloj
  // contra el que se compara `PRESUPUESTO_ARISTAS_MS` más abajo.
  const inicio = Date.now();
  const supabase = createAdminClient();
  const ahora = new Date();

  const recordatorios = await despacharRecordatorios(supabase, ahora);
  const vencimientos = await despacharVencimientos(supabase, ahora);
  // El coach va ANTES de los reintentos y DESPUÉS del resto a propósito: es lo
  // único de esta ruta que llama al modelo, así que es lo único que puede
  // tardar decenas de segundos o quedarse sin cuota. Poniéndolo aquí, un coach
  // lento no retrasa recordatorios ni vencimientos, y el reintento de lo que ya
  // estaba en la bandeja sigue corriendo detrás con lo que quede de minuto.
  const coach = await despacharCoach(supabase, ahora, inicio);
  const identidad = await despacharIdentidad(supabase, ahora, inicio);
  const estilo = await despacharEstilo(supabase, ahora, inicio);
  const insights = await despacharInsightsHabitos(supabase, ahora, inicio);
  const briefs = await despacharBriefs(supabase, ahora, inicio);
  // Spec 2026-11-30 §11: una vez por semana, solo para DESARROLLADOR_EMAIL.
  const desarrollador = Date.now() - inicio < 40_000 ? await despacharNotaDesarrollador(supabase, ahora) : 0;
  const reintentos = await reintentarPendientes(supabase);

  // «creados» y «entregados» se cuentan aparte a propósito: sin ningún
  // dispositivo suscrito se crean avisos que no se entregan, y mezclarlo
  // haría parecer que el reloj no hizo nada.
  return NextResponse.json({ ok: true, recordatorios, vencimientos, coach, identidad, estilo, insights, briefs, desarrollador, entregados: reintentos });
}

type Admin = ReturnType<typeof createAdminClient>;

/** Zona y hora del resumen de cada usuario, en una sola consulta. */
async function preferencias(supabase: Admin, userIds: string[]) {
  const [{ data: perfiles }, { data: prefs }] = await Promise.all([
    supabase.from("profiles").select("user_id, timezone").in("user_id", userIds),
    supabase.from("notification_prefs").select("*").in("user_id", userIds)
  ]);

  const zonaPorUsuario = new Map(
    (perfiles ?? []).map((p) => [
      p.user_id,
      p.timezone && isValidTimeZone(p.timezone) ? p.timezone : DEFAULT_TIMEZONE
    ])
  );
  const prefsPorUsuario = new Map((prefs ?? []).map((p) => [p.user_id, p]));

  return { zonaPorUsuario, prefsPorUsuario };
}

async function despacharRecordatorios(supabase: Admin, ahora: Date): Promise<number> {
  // `remind_on <= hoy+1` en UTC y no la fecha exacta: alguien en Asia ya puede
  // estar en el día siguiente respecto al servidor, y filtrar por el hoy de
  // Vercel le escondería su propio recordatorio de esta mañana.
  const limite = todayInTimeZone("UTC", new Date(ahora.getTime() + 86_400_000));

  const { data: filas } = await supabase
    .from("reminders")
    .select("id, user_id, subject_type, subject_id, text, remind_on, remind_at")
    .eq("done", false)
    .is("notified_at", null)
    .lte("remind_on", limite)
    .order("remind_on", { ascending: true })
    .limit(LOTE);

  if (!filas?.length) return 0;

  const userIds = [...new Set(filas.map((f) => f.user_id))];
  const { zonaPorUsuario, prefsPorUsuario } = await preferencias(supabase, userIds);

  let enviados = 0;

  for (const userId of userIds) {
    const prefs = prefsPorUsuario.get(userId);
    // Sin fila de preferencias = todo encendido (0049).
    if (prefs && !prefs.reminders) continue;

    const zona = zonaPorUsuario.get(userId) ?? DEFAULT_TIMEZONE;
    const pendientes: ReminderPendiente[] = filas
      .filter((f) => f.user_id === userId)
      .map((f) => ({
        id: f.id,
        subjectType: f.subject_type as "task" | "comment",
        subjectId: f.subject_id,
        text: f.text,
        remindOnISO: f.remind_on,
        remindAt: f.remind_at
      }));

    const tocan = recordatoriosQueTocan(pendientes, {
      todayISO: todayInTimeZone(zona, ahora),
      horaLocal: timeInTimeZone(zona, ahora),
      digestHour: prefs?.digest_hour ?? 8
    });

    for (const r of tocan) {
      await notifySystem({
        userId,
        kind: "reminder",
        title: "Recordatorio",
        body: r.text || "Tenías algo apuntado para ahora.",
        // Un recordatorio sobre un comentario lleva a su hilo; sobre una tarea,
        // a la tarea. El sujeto no tiene FK (0038) porque apunta a dos tablas.
        href: r.subjectType === "task" ? `/execution?task=${r.subjectId}` : "/home",
        dedupeKey: `reminder:${r.id}`
      });

      // Se marca SIEMPRE, aunque el push no saliera: el aviso ya está en la
      // bandeja y la campana lo enseña. Reintentar el envío es trabajo de
      // `reintentarPendientes`, no de volver a evaluar el recordatorio.
      await supabase.from("reminders").update({ notified_at: new Date().toISOString() }).eq("id", r.id);
      enviados++;
    }
  }

  return enviados;
}

async function despacharVencimientos(supabase: Admin, ahora: Date): Promise<number> {
  // Solo quienes tienen algo asignado POR ID. Las asignaciones antiguas que se
  // quedaron sin `user_id` en el backfill de 0050 no avisan: es preferible el
  // silencio a avisar a quien se llame parecido.
  const { data: asignaciones } = await supabase
    .from("task_assignees")
    .select("user_id, tasks!inner(id, title, due, status)")
    .not("user_id", "is", null)
    .not("tasks.due", "is", null)
    .not("tasks.status", "in", "(Completed,Cancelled)")
    .limit(2000);

  if (!asignaciones?.length) return 0;

  type Fila = { user_id: string | null; tasks: { id: string; title: string; due: string | null } | null };
  const porUsuario = new Map<string, TareaConVencimiento[]>();
  for (const fila of asignaciones as unknown as Fila[]) {
    if (!fila.user_id || !fila.tasks?.due) continue;
    const lista = porUsuario.get(fila.user_id) ?? [];
    lista.push({ id: fila.tasks.id, title: fila.tasks.title, dueISO: fila.tasks.due });
    porUsuario.set(fila.user_id, lista);
  }

  const userIds = [...porUsuario.keys()];
  if (!userIds.length) return 0;
  const { zonaPorUsuario, prefsPorUsuario } = await preferencias(supabase, userIds);

  let enviados = 0;

  for (const [userId, tareas] of porUsuario) {
    const prefs = prefsPorUsuario.get(userId);
    if (prefs && !prefs.due_digest) continue;

    const zona = zonaPorUsuario.get(userId) ?? DEFAULT_TIMEZONE;
    const digestHour = prefs?.digest_hour ?? 8;
    const horaLocal = timeInTimeZone(zona, ahora);

    // Una vez al día, a partir de su hora. El `dedupe_key` con la fecha local
    // es lo que impide que las pasadas siguientes repitan el aviso.
    if (Number(horaLocal.slice(0, 2)) < digestHour) continue;

    const hoy = todayInTimeZone(zona, ahora);
    const resumen = resumenDeVencimientos(tareas, hoy);
    if (!resumen) continue;

    const ok = await notifySystem({
      userId,
      kind: "task.due",
      title: resumen.title,
      body: resumen.body,
      href: "/execution",
      dedupeKey: `due:${hoy}`
    });
    if (ok) enviados++;
  }

  return enviados;
}

/**
 * EL COACH DE VIDA: dos mensajes al día, a la hora local de cada quien.
 *
 * POR QUÉ CUELGA DE ESTE RELOJ Y NO DE UNO NUEVO
 * Aquí ya estaba resuelto todo lo difícil: pg_cron pasa cada cinco minutos
 * (0051), la hora local de cada usuario se sabe resolver, y el UNIQUE de
 * `dedupe_key` hace que repetir una pasada no repita un aviso. Un cron aparte
 * habría tenido que reinventar las tres cosas.
 *
 * EL TOPE DE CINCO POR PASADA, que es la decisión que más se nota:
 * generar un mensaje son varios segundos contra el modelo, y esta ruta tiene
 * `maxDuration = 60`. Sin tope, doce usuarios a la misma hora dejarían la
 * petición cortada a la mitad y —peor— se llevarían por delante los reintentos
 * de la bandeja. Con doce pasadas por hora y una ventana de recuperación de
 * tres horas (`VENTANA_HORAS`), a nadie se le pierde el mensaje: se le retrasa
 * unos minutos.
 *
 * NUNCA LANZA. Un usuario cuyo mensaje falla —cuota agotada, zona horaria rota,
 * el modelo devolviendo basura— no puede dejar al resto sin el suyo.
 *
 * LAS SUGERENCIAS DEL GRAFO (`proponerAristas`) VIVEN AQUÍ Y NO EN
 * `generarYGuardarMensajeDiario`, y en un orden preciso: después de que
 * `notifySystem` deje escrito el dedupe de ESTE mensaje. Es la segunda llamada
 * al modelo del camino matutino, y si viviera dentro de la generación del
 * mensaje, un platform kill a mitad de esa llamada dejaría el mensaje y las
 * propuestas ya guardados pero el dedupe sin escribir — el siguiente tick de
 * cinco minutos no vería `yaEstaba` y volvería a generar y mandar el mensaje
 * entero por segunda vez. Puesta aquí, lo peor que pasa si se corta a media
 * llamada es que un usuario se queda sin sugerencias de arista ese día.
 */
const LOTE_COACH = 5;

/**
 * Tope de milisegundos ya gastados en ESTA pasada del despachador para todavía
 * intentar `proponerAristas`. `maxDuration` es 60s y `LOTE_COACH` deja pasar
 * hasta cinco mensajes con su propia llamada al modelo; sumarle una segunda
 * llamada por usuario sin límite podría dejar la petición cortada a mitad de
 * `proponerAristas` — que nunca lanza, pero si el proceso muere de verdad por
 * el timeout, la propuesta insertada a medias no es peor que no proponer nada.
 * Por debajo de este tope hay margen de sobra; por encima, se prefiere dejar
 * tiempo para `reintentarPendientes`, que corre después, y perder solo las
 * sugerencias de arista de ese usuario por hoy.
 */
const PRESUPUESTO_ARISTAS_MS = 35_000;

async function despacharCoach(supabase: Admin, ahora: Date, inicio: number): Promise<number> {
  // Solo quien tiene perfil, que es todo el mundo. Se leen las dos tablas de
  // golpe en vez de una consulta por usuario: son dos viajes, no doscientos.
  const [{ data: perfiles }, { data: prefs }] = await Promise.all([
    supabase.from("profiles").select("user_id, timezone").limit(1000),
    supabase.from("notification_prefs").select("user_id, coach_enabled, coach_morning_hour, coach_night_hour, coach_push")
  ]);

  if (!perfiles?.length) return 0;
  const prefsPorUsuario = new Map((prefs ?? []).map((p) => [p.user_id, p]));

  let enviados = 0;

  for (const perfil of perfiles) {
    if (enviados >= LOTE_COACH) break;

    const zona = perfil.timezone && isValidTimeZone(perfil.timezone) ? perfil.timezone : DEFAULT_TIMEZONE;
    const fila = prefsPorUsuario.get(perfil.user_id);
    // Sin fila de preferencias = todo encendido (0049), igual que el resto.
    const momento = momentoQueToca(timeInTimeZone(zona, ahora), {
      enabled: fila?.coach_enabled ?? PREFS_POR_DEFECTO.enabled,
      morningHour: fila?.coach_morning_hour ?? PREFS_POR_DEFECTO.morningHour,
      nightHour: fila?.coach_night_hour ?? PREFS_POR_DEFECTO.nightHour
    });
    if (!momento) continue;

    const hoy = todayInTimeZone(zona, ahora);
    const dedupeKey = claveDelCoach(momento, hoy);

    // Se comprueba ANTES de llamar al modelo, no después: la idempotencia de
    // `notifySystem` evitaría el aviso duplicado, pero no la llamada —y esa es
    // la que cuesta cuota y segundos. Doce pasadas por hora la harían doce
    // veces para tirar once.
    const { data: yaEstaba } = await supabase
      .from("notifications")
      .select("id")
      .eq("user_id", perfil.user_id)
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    if (yaEstaba) continue;

    try {
      const mensaje = await generarYGuardarMensajeDiario({
        supabase,
        userId: perfil.user_id,
        momento,
        today: hoy
      });
      if (!mensaje.ok) continue;

      await notifySystem({
        userId: perfil.user_id,
        kind: "coach",
        title: momento === "morning" ? "Tu día, en corto" : "Cierre del día",
        body: mensaje.resumen ?? "",
        // Lleva al chat, que es donde está el mensaje entero y donde se le
        // puede contestar. El aviso es el titular; la conversación es el sitio.
        href: iaDeepSeek().activa ? "/home?centro=1" : "/home?chat=1",
        dedupeKey,
        // Spec 2026-11-30: con la IA del Centro, el coach escribe en el Centro
        // y el aviso solo sale si la persona lo pidió (apagado por defecto).
        silencioso: iaDeepSeek().activa && !(fila?.coach_push ?? false)
      });
      enviados++;

      // Por la mañana y solo entonces, y SOLO si todavía hay margen de tiempo:
      // ver el porqué del orden y del tope en la cabecera de esta función.
      if (momento === "morning" && Date.now() - inicio < PRESUPUESTO_ARISTAS_MS) {
        const aristas = await proponerAristas({
          supabase,
          userId: perfil.user_id,
          autorizados: mensaje.domains ?? []
        });
        await supabase.from("audit_log").insert({
          user_id: perfil.user_id,
          action: "ai.graph.suggestions",
          object: hoy,
          meta: { aristas }
        });
      }
    } catch {
      // Ni un perfil roto ni una cuota agotada pueden dejar al resto sin su
      // mensaje. Se sigue con el siguiente, en silencio: el rastro de lo que sí
      // salió está en `audit_log`.
      continue;
    }
  }

  return enviados;
}

/**
 * Fotos por pasada. Cada una son unas diez consultas y ningún modelo; veinte
 * caben con holgura en lo que el coach deja de minuto.
 */
const LOTE_IDENTIDAD = 20;
/** Más allá de esto se deja el resto para la siguiente pasada: los reintentos van detrás. */
const PRESUPUESTO_IDENTIDAD_MS = 45_000;

/**
 * LA FOTO NOCTURNA DEL IDENTITY SCORE (D-160).
 *
 * En la última hora del día local de cada persona, calcula su puntuación con
 * `loadScoreContext` —la MISMA carga que usa la pantalla, en modo servicio— y
 * la guarda en `identity_scores`. Es lo que dibuja la evolución.
 *
 * Idempotente por la clave (user_id, local_date): antes de calcular se mira si
 * la foto de hoy ya está, así que las doce pasadas de la hora hacen una sola
 * foto. Sin hábitos no hay puntuación y no se guarda nada.
 *
 * No depende de `coach_enabled`: no llama al modelo ni manda avisos, solo
 * guarda una cifra de la propia persona. Nunca lanza.
 */
async function despacharIdentidad(supabase: Admin, ahora: Date, inicio: number): Promise<number> {
  const { data: perfiles } = await supabase.from("profiles").select("user_id, timezone").limit(1000);
  if (!perfiles?.length) return 0;

  let fotos = 0;
  for (const perfil of perfiles) {
    if (fotos >= LOTE_IDENTIDAD || Date.now() - inicio > PRESUPUESTO_IDENTIDAD_MS) break;

    const zona = perfil.timezone && isValidTimeZone(perfil.timezone) ? perfil.timezone : DEFAULT_TIMEZONE;
    if (!tocaFotoDeIdentidad(timeInTimeZone(zona, ahora))) continue;
    const hoy = todayInTimeZone(zona, ahora);

    try {
      const { data: yaEsta } = await supabase
        .from("identity_scores")
        .select("local_date")
        .eq("user_id", perfil.user_id)
        .eq("local_date", hoy)
        .maybeSingle();
      if (yaEsta) continue;

      const { count } = await supabase.from("habits").select("id", { count: "exact", head: true }).eq("user_id", perfil.user_id);
      if (!count) continue;

      const ctx = await loadScoreContext({
        supabase,
        userId: perfil.user_id,
        today: hoy,
        timeZone: zona,
        modo: "servicio",
        sources: await fuentesDe(supabase, perfil.user_id)
      });
      const score = scoreOf(ctx);
      if (score.score === null) continue;

      const { error } = await supabase.from("identity_scores").upsert(
        {
          user_id: perfil.user_id,
          local_date: hoy,
          score: score.score,
          components: score.components.map((c) => ({ key: c.key, value: c.value, weight: c.weight })),
          formula_version: score.formulaVersion
        },
        { onConflict: "user_id,local_date" }
      );
      if (!error) fotos++;
    } catch {
      continue;
    }
  }
  return fotos;
}

/** Análisis por pasada: cada uno es una llamada al modelo de varios segundos. */
const LOTE_INSIGHTS = 3;
/** Pasado esto no se empieza otro análisis: los reintentos de la bandeja van detrás. */
const PRESUPUESTO_INSIGHTS_MS = 30_000;

/**
 * LOS INSIGHTS NOCTURNOS DE HÁBITOS (D-163).
 *
 * En la ventana de la noche del coach (misma preferencia: `coach_enabled` y
 * `coach_night_hour`), analiza el historial de hábitos con el mismo núcleo que
 * el botón «Analizar» (`prepararAnalisis` + `recomendarYGuardar`), en modo
 * servicio. Las recomendaciones caen en `recommendations` con dominio
 * `habits` y se leen en Hoy de Rutinas y en el panel de Desarrollo.
 *
 * Una vez por noche: la fila de `ai_job_runs` se inserta ANTES de llamar al
 * modelo, y la clave primaria impide que dos pasadas lo hagan a la vez. Y solo
 * si hay algo nuevo: si la huella de los hechos es la de la última ejecución,
 * no se llama. Nunca lanza.
 */
async function despacharInsightsHabitos(supabase: Admin, ahora: Date, inicio: number): Promise<number> {
  if (Date.now() - inicio > PRESUPUESTO_INSIGHTS_MS) return 0;

  const [{ data: perfiles }, { data: prefs }] = await Promise.all([
    supabase.from("profiles").select("user_id, timezone").limit(1000),
    supabase.from("notification_prefs").select("user_id, coach_enabled, coach_morning_hour, coach_night_hour, coach_push")
  ]);
  if (!perfiles?.length) return 0;
  const prefsPorUsuario = new Map((prefs ?? []).map((p) => [p.user_id, p]));

  let analizados = 0;
  for (const perfil of perfiles) {
    if (analizados >= LOTE_INSIGHTS || Date.now() - inicio > PRESUPUESTO_INSIGHTS_MS) break;

    const zona = perfil.timezone && isValidTimeZone(perfil.timezone) ? perfil.timezone : DEFAULT_TIMEZONE;
    const fila = prefsPorUsuario.get(perfil.user_id);
    const momento = momentoQueToca(timeInTimeZone(zona, ahora), {
      enabled: fila?.coach_enabled ?? PREFS_POR_DEFECTO.enabled,
      morningHour: fila?.coach_morning_hour ?? PREFS_POR_DEFECTO.morningHour,
      nightHour: fila?.coach_night_hour ?? PREFS_POR_DEFECTO.nightHour
    });
    if (momento !== "night") continue;
    const hoy = todayInTimeZone(zona, ahora);

    try {
      const { data: yaCorrio } = await supabase
        .from("ai_job_runs")
        .select("local_date")
        .eq("user_id", perfil.user_id)
        .eq("job", JOB_INSIGHTS_HABITOS)
        .eq("local_date", hoy)
        .maybeSingle();
      if (yaCorrio) continue;

      const { count } = await supabase.from("habits").select("id", { count: "exact", head: true }).eq("user_id", perfil.user_id);
      if (!count) continue;

      const preparado = await prepararAnalisis({ supabase, userId: perfil.user_id, scope: "habits", today: hoy, modo: "servicio" });
      const huella = preparado.ok ? huellaDeHechos(preparado.context) : "";

      // La guarda se escribe ANTES de llamar al modelo. Si otra pasada ganó la
      // carrera, el insert choca con la clave primaria y esta se retira.
      const { error: guarda } = await supabase.from("ai_job_runs").insert({
        user_id: perfil.user_id,
        job: JOB_INSIGHTS_HABITOS,
        local_date: hoy,
        facts_hash: huella,
        outcome: preparado.ok ? "en_curso" : preparado.reason.slice(0, 200)
      });
      if (guarda || !preparado.ok) continue;

      const { data: anterior } = await supabase
        .from("ai_job_runs")
        .select("facts_hash")
        .eq("user_id", perfil.user_id)
        .eq("job", JOB_INSIGHTS_HABITOS)
        .lt("local_date", hoy)
        // Solo cuenta como «ya analizado» una noche que terminó bien: si ayer
        // falló (cuota, red), la misma huella hoy SÍ se vuelve a intentar.
        .like("outcome", "hecho%")
        .order("local_date", { ascending: false })
        .limit(1)
        .maybeSingle();

      const decision = debeAnalizar(preparado.context.facts.length, huella, anterior?.facts_hash ?? null);
      if (decision !== "analizar") {
        await supabase.from("ai_job_runs").update({ outcome: decision }).eq("user_id", perfil.user_id).eq("job", JOB_INSIGHTS_HABITOS).eq("local_date", hoy);
        continue;
      }

      const resultado = await recomendarYGuardar({
        supabase,
        userId: perfil.user_id,
        scope: "habits",
        context: preparado.context,
        origen: "nocturno",
        // El día local de la persona, el mismo que ya deduplica `ai_job_runs`.
        // Solo lo usa el camino del Kernel (D-175), que no debe recalcular
        // fechas: `new Date()` en el servidor es otro huso.
        today: hoy
      });
      await supabase
        .from("ai_job_runs")
        .update({ outcome: resultado.ok ? `hecho:${resultado.created}` : `fallido:${(resultado.reason ?? "").slice(0, 180)}` })
        .eq("user_id", perfil.user_id)
        .eq("job", JOB_INSIGHTS_HABITOS)
        .eq("local_date", hoy);
      analizados++;
    } catch {
      continue;
    }
  }
  return analizados;
}

/**
 * Avisos que quedaron en la bandeja sin salir: el teléfono estaba sin red, o
 * el servicio de push devolvió un 5xx. Se reintentan unas pocas veces y se
 * dejan estar — el aviso sigue en la campana, que es lo que importa.
 */
async function reintentarPendientes(supabase: Admin): Promise<number> {
  const { data: filas } = await supabase
    .from("notifications")
    .select("id, user_id, title, body, href, dedupe_key, delivery_attempts")
    .is("delivered_at", null)
    .lt("delivery_attempts", MAX_INTENTOS)
    .order("created_at", { ascending: true })
    .limit(LOTE);

  if (!filas?.length) return 0;

  const { sendPush } = await import("@/lib/push/send");
  let entregados = 0;

  for (const n of filas) {
    const resultado = await sendPush(n.user_id, {
      title: n.title,
      body: n.body,
      href: n.href,
      dedupeKey: n.dedupe_key
    });

    await supabase
      .from("notifications")
      .update({
        delivered_at: resultado.sent > 0 ? new Date().toISOString() : null,
        delivery_attempts: n.delivery_attempts + 1
      })
      .eq("id", n.id);

    if (resultado.sent > 0) entregados++;
  }

  return entregados;
}

/**
 * LA OTRA MITAD DEL EXPERIMENTO (D-164).
 *
 * Cada mañana se guarda CON QUÉ ESTILO se le habló a alguien
 * (`identity_brief_style`, mitad de arriba). Esto, cada noche, cierra el día y
 * escribe QUÉ PASÓ: cuánto cumplió, con qué ánimo y energía, qué le resonó y si
 * hizo la acción concreta que se le propuso.
 *
 * Va en la misma ventana que la foto del Identity Score y por el mismo motivo:
 * las dos necesitan que el día haya terminado de verdad en la zona de esa
 * persona. Medir a mediodía daría cumplimientos a medias que después se
 * correlacionarían con el tono del brief, que es la manera más silenciosa de
 * aprender una mentira.
 *
 * NO LLAMA AL MODELO. Es aritmética sobre datos que ya están, así que es barato
 * y va después del coach y de los insights, que sí gastan cuota.
 *
 * Mide el día ANTERIOR, no el de hoy: el brief de hoy todavía tiene por delante
 * las horas en las que puede pasar algo.
 */
async function despacharEstilo(supabase: Admin, ahora: Date, inicio: number): Promise<number> {
  const { data: perfiles } = await supabase.from("profiles").select("user_id, timezone").limit(1000);
  if (!perfiles?.length) return 0;

  let medidos = 0;
  for (const perfil of perfiles) {
    if (medidos >= LOTE_IDENTIDAD || Date.now() - inicio > PRESUPUESTO_IDENTIDAD_MS) break;

    const zona = perfil.timezone && isValidTimeZone(perfil.timezone) ? perfil.timezone : DEFAULT_TIMEZONE;
    if (!tocaFotoDeIdentidad(timeInTimeZone(zona, ahora))) continue;

    const hoy = todayInTimeZone(zona, ahora);
    const ayer = addDaysISO(hoy, -1);

    try {
      // Solo lo que sigue sin medir. `measured_at` nulo es «el día no cerró»;
      // una fila ya medida no se vuelve a tocar ni aunque cambien las
      // reacciones después, porque el experimento era el de ese día.
      const { data: fila } = await supabase
        .from("identity_brief_style")
        .select("brief_id, measured_at")
        .eq("user_id", perfil.user_id)
        .eq("local_date", ayer)
        .is("measured_at", null)
        .maybeSingle();
      if (!fila) continue;

      const [{ data: brief }, { data: checkin }, ctx] = await Promise.all([
        supabase.from("identity_briefs").select("reactions, action_done, daily_action").eq("id", fila.brief_id).maybeSingle(),
        supabase.from("daily_reflections").select("mood, energy").eq("user_id", perfil.user_id).eq("local_date", ayer).maybeSingle(),
        loadScoreContext({
          supabase,
          userId: perfil.user_id,
          today: hoy,
          timeZone: zona,
          modo: "servicio",
          sources: await fuentesDe(supabase, perfil.user_id)
        })
      ]);

      const resultado = medirDia({
        completionPct: completionRate(ctx.series, ayer, ayer, hoy),
        mood: checkin?.mood ?? null,
        energy: checkin?.energy ?? null,
        reactions: (brief?.reactions as Record<string, string>) ?? {},
        // Sin acción propuesta no hay nada que marcar, y `false` mentiría: no
        // es que no la hiciera, es que no se la pidieron.
        actionDone: brief?.daily_action ? (brief.action_done ?? false) : null
      });

      const { error } = await supabase
        .from("identity_brief_style")
        .update({
          measured_at: ahora.toISOString(),
          completion_pct: resultado.completionPct,
          mood: resultado.mood,
          energy: resultado.energy,
          reaction_score: resultado.reactionScore,
          action_done: resultado.actionDone,
          outcome_score: resultado.outcomeScore
        })
        .eq("brief_id", fila.brief_id);
      if (!error) medidos++;
    } catch {
      // Un perfil con datos raros no puede dejar sin medir a los demás.
      continue;
    }
  }
  return medidos;
}

/** Briefs por pasada: cada uno es una llamada al modelo de varios segundos. */
const LOTE_BRIEFS = 3;
/** Pasado esto no se empieza otro: los reintentos de la bandeja van detrás. */
const PRESUPUESTO_BRIEFS_MS = 35_000;

/**
 * EL BRIEF, ESCRITO ANTES DE QUE LO PIDAN.
 *
 * Nació de un problema de despliegue y acabó siendo mejor producto. El agente
 * vive en un servicio que, en los planes baratos, se apaga solo y tarda cerca de
 * un minuto en despertar. El presupuesto del botón son veinte segundos, así que
 * el primer brief de cada mañana —justo el que importa— lo escribía siempre el
 * respaldo: el agente parecía roto estando sano.
 *
 * Escribiéndolo a las cuatro de la madrugada, el arranque en frío deja de
 * importar porque no hay nadie esperando, y por la mañana abrir Hoy no cuesta ni
 * una llamada al modelo: la fila ya está. El botón «Otro» sigue siendo síncrono,
 * que es lo correcto — ahí sí hay alguien mirando.
 *
 * TRES GUARDAS, y las tres hacen falta:
 *
 *  1. **No se le pide nada a un agente dormido.** Primero `/health`, que es
 *     barato y no pide secreto. Si no contesta, esa misma llamada ya empezó a
 *     despertarlo y la siguiente pasada —cinco minutos después— lo encontrará
 *     listo. La hora entera da doce oportunidades.
 *  2. **Un intento por persona y día**, con la fila de `ai_job_runs` escrita
 *     ANTES de llamar al modelo. Sin esto, doce pasadas fallidas agotarían el
 *     tope de tres generaciones diarias y la persona no podría ni generarlo a
 *     mano: el arreglo automático le habría quitado el manual.
 *  3. **Si ya hay brief de hoy, no se toca.** Quien madrugó más que el reloj ya
 *     tiene el suyo.
 *
 * Nunca lanza: un perfil que falle no puede dejar a los demás sin brief.
 */
async function despacharBriefs(supabase: Admin, ahora: Date, inicio: number): Promise<number> {
  if (Date.now() - inicio > PRESUPUESTO_BRIEFS_MS) return 0;

  const { data: perfiles } = await supabase.from("profiles").select("user_id, timezone").limit(1000);
  if (!perfiles?.length) return 0;

  // El estado del agente se consulta UNA vez por pasada y no por persona: es el
  // mismo contenedor para todos, y doce llamadas a `/health` seguidas solo
  // gastarían el presupuesto.
  let estado: Awaited<ReturnType<typeof despertarAgente>> | null = null;

  let escritos = 0;
  for (const perfil of perfiles) {
    if (escritos >= LOTE_BRIEFS || Date.now() - inicio > PRESUPUESTO_BRIEFS_MS) break;

    const zona = perfil.timezone && isValidTimeZone(perfil.timezone) ? perfil.timezone : DEFAULT_TIMEZONE;
    if (!tocaBriefDelDia(timeInTimeZone(zona, ahora))) continue;
    const hoy = todayInTimeZone(zona, ahora);

    try {
      const { data: yaEsta } = await supabase
        .from("identity_briefs")
        .select("local_date")
        .eq("user_id", perfil.user_id)
        .eq("local_date", hoy)
        .maybeSingle();
      if (yaEsta) continue;

      if (estado === null) estado = await despertarAgente();
      // Dormido: no se escribe guarda ni se gasta intento. Se vuelve en cinco
      // minutos, con el contenedor ya en pie por esta misma llamada.
      if (estado === "durmiendo") return escritos;

      const hechas = await generacionesDeHoy(supabase, perfil.user_id, hoy);
      if (hechas >= MAX_GENERACIONES) continue;

      // La guarda va ANTES del modelo. Si otra pasada ganó la carrera, el insert
      // choca con la clave primaria y esta se retira.
      const { error: guarda } = await supabase.from("ai_job_runs").insert({
        user_id: perfil.user_id,
        job: JOB_BRIEF_DEL_DIA,
        local_date: hoy,
        outcome: "en_curso"
      });
      if (guarda) continue;

      const resultado = await generarManifestacion({
        supabase,
        userId: perfil.user_id,
        today: hoy,
        timeZone: zona,
        sources: await fuentesDe(supabase, perfil.user_id),
        modo: "servicio"
      });

      if (!resultado.ok) {
        // Sin identidad declarada o con la IA apagada. No es un fallo del
        // sistema y no merece reintento: es una elección de esa persona.
        await supabase
          .from("ai_job_runs")
          .update({ outcome: resultado.reason.slice(0, 200) })
          .eq("user_id", perfil.user_id)
          .eq("job", JOB_BRIEF_DEL_DIA)
          .eq("local_date", hoy);
        continue;
      }

      const guardado = await guardarBrief({
        supabase,
        userId: perfil.user_id,
        today: hoy,
        producido: { ...resultado.producido, meta: { ...resultado.producido.meta, origen: "nocturno" } },
        hechas,
        reemplaza: false
      });

      await supabase
        .from("ai_job_runs")
        .update({ outcome: guardado.ok ? `hecho:${resultado.producido.generator}` : "fallido" })
        .eq("user_id", perfil.user_id)
        .eq("job", JOB_BRIEF_DEL_DIA)
        .eq("local_date", hoy);

      if (guardado.ok) escritos++;
    } catch {
      continue;
    }
  }
  return escritos;
}
