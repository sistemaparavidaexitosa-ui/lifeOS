import "server-only";
import { iaDeepSeek } from "@/config/env";
import { aHerramientaOpenAI, type HerramientaOpenAI } from "@/lib/domain/centro/ia/openai.ts";
import type { FunctionDeclaration, GeminiSchema } from "@/lib/domain/ai/tools.ts";

/**
 * DEEPSEEK, EN FORMATO OPENAI (spec 2026-11-30, §7.1).
 *
 * Verificado en api-docs.deepseek.com el 2026-12-01:
 * - `POST {base}/chat/completions`, `tools` como OpenAI, resultados como
 *   mensajes `role: "tool"`.
 * - El modo «thinking» viene ENCENDIDO por defecto. Con `tools`, el
 *   `reasoning_content` de todos los turnos anteriores HAY que devolverlo o la
 *   API contesta 400: por eso el mensaje del asistente se reenvía ENTERO, tal
 *   cual llegó, igual que se hace con el `thoughtSignature` de Gemini.
 * - JSON: `response_format: {type: "json_object"}`, la palabra «json» en el
 *   prompt, y si la salida no es JSON válido la API la cambia por espacios.
 * - Búsqueda y lectura web: `POST /v1/tools/search` y `/v1/tools/fetch`, con la
 *   misma llave.
 *
 * NUNCA LANZA (D-021): todo sale por `{ ok: false, reason }`.
 */

export type Mensaje =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: LlamadaHerramienta[]; reasoning_content?: string | null; [k: string]: unknown }
  | { role: "tool"; tool_call_id: string; content: string };

export interface LlamadaHerramienta {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

interface RespuestaChat {
  choices?: { message?: Extract<Mensaje, { role: "assistant" }>; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string };
}

export interface EntradaConversar {
  mensajes: Mensaje[];
  herramientas: HerramientaOpenAI[];
  /** Ejecuta en el servidor y devuelve lo que verá el modelo. */
  ejecutar: (nombre: string, args: Record<string, unknown>) => Promise<unknown>;
  modelo?: string;
  maxRondas?: number;
  /** Hora límite absoluta (ms epoch): pasada, se le quitan las herramientas y contesta. */
  hastaMs?: number;
  /** `false` apaga el modo thinking: más rápido para los turnos. */
  pensar?: boolean;
  maxTokens?: number;
}

export interface SalidaConversar {
  ok: boolean;
  texto: string;
  reason?: string;
  rondas: number;
  modelo: string;
  /** Las llamadas que se hicieron, para el rastro. */
  llamadas: { nombre: string; ms: number; error: boolean }[];
}

const TIMEOUT_LLAMADA_MS = 40_000;

async function llamar(cuerpo: Record<string, unknown>, timeoutMs: number): Promise<{ ok: true; body: RespuestaChat } | { ok: false; reason: string; status?: number }> {
  const config = iaDeepSeek();
  if (!config.apiKey) return { ok: false, reason: "Falta DEEPSEEK_API_KEY." };
  let res: Response;
  try {
    res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(Math.max(1000, timeoutMs))
    });
  } catch (e) {
    const abortada = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { ok: false, reason: abortada ? "DeepSeek tardó demasiado en responder." : e instanceof Error ? e.message : "No se pudo contactar con DeepSeek." };
  }
  let body: RespuestaChat | null = null;
  try {
    body = (await res.json()) as RespuestaChat;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const detalle = body?.error?.message ?? "";
    const motivo =
      res.status === 401
        ? "DeepSeek rechazó la llave (401)."
        : res.status === 402
          ? "La cuenta de DeepSeek no tiene saldo (402)."
          : res.status === 429
            ? "DeepSeek está limitando las peticiones (429)."
            : `DeepSeek respondió ${res.status}.`;
    return { ok: false, reason: detalle ? `${motivo} ${detalle}` : motivo, status: res.status };
  }
  if (!body) return { ok: false, reason: "DeepSeek devolvió una respuesta ilegible." };
  return { ok: true, body };
}

function parsearArgs(texto: string): Record<string, unknown> {
  try {
    const v = JSON.parse(texto || "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Tope del texto que vuelve al modelo por herramienta: el resto se corta con aviso. */
const MAX_RESULTADO = 24_000;

function serializar(v: unknown): string {
  let s: string;
  try {
    s = typeof v === "string" ? v : JSON.stringify(v);
  } catch {
    s = String(v);
  }
  return s.length > MAX_RESULTADO ? `${s.slice(0, MAX_RESULTADO)}… [recortado: pide menos filas]` : s;
}

/**
 * El bucle del agente: el modelo pide herramientas, se ejecutan, vuelve a
 * pensar; hasta que contesta texto, se acaban las rondas o el tiempo.
 */
export async function conversar(entrada: EntradaConversar): Promise<SalidaConversar> {
  const config = iaDeepSeek();
  const modelo = entrada.modelo ?? config.modelo;
  const maxRondas = entrada.maxRondas ?? 8;
  const mensajes = [...entrada.mensajes];
  const llamadas: SalidaConversar["llamadas"] = [];

  for (let ronda = 0; ronda <= maxRondas; ronda += 1) {
    const sinTiempo = entrada.hastaMs !== undefined && Date.now() > entrada.hastaMs - 8000;
    const ultima = ronda === maxRondas || sinTiempo;
    const cuerpo: Record<string, unknown> = {
      model: modelo,
      messages: mensajes,
      max_tokens: entrada.maxTokens ?? 4000,
      ...(entrada.pensar === false ? { thinking: { type: "disabled" } } : {})
    };
    if (entrada.herramientas.length) {
      cuerpo.tools = entrada.herramientas;
      // En la última vuelta no se le quitan las herramientas (romperia el
      // historial con `reasoning_content`): se le prohíbe usarlas.
      if (ultima) cuerpo.tool_choice = "none";
    }
    const restante = entrada.hastaMs !== undefined ? Math.min(TIMEOUT_LLAMADA_MS, entrada.hastaMs - Date.now()) : TIMEOUT_LLAMADA_MS;
    const r = await llamar(cuerpo, restante);
    if (!r.ok) return { ok: false, texto: "", reason: r.reason, rondas: ronda, modelo, llamadas };

    const choice = r.body.choices?.[0];
    const msg = choice?.message;
    if (!msg) return { ok: false, texto: "", reason: "DeepSeek devolvió una respuesta vacía.", rondas: ronda, modelo, llamadas };

    const pide = msg.tool_calls ?? [];
    if (!pide.length || ultima) {
      const texto = (msg.content ?? "").trim();
      if (!texto) {
        return { ok: false, texto: "", reason: choice?.finish_reason === "length" ? "La respuesta se cortó por larga." : "DeepSeek no dijo nada.", rondas: ronda, modelo, llamadas };
      }
      return { ok: true, texto, rondas: ronda, modelo, llamadas };
    }

    // VERBATIM: con su `reasoning_content`.
    mensajes.push(msg);
    for (const llamada of pide) {
      const inicio = Date.now();
      let salida: unknown;
      let error = false;
      try {
        salida = await entrada.ejecutar(llamada.function.name, parsearArgs(llamada.function.arguments));
      } catch (e) {
        error = true;
        salida = { error: e instanceof Error ? e.message : "La herramienta falló." };
      }
      if (salida && typeof salida === "object" && "error" in (salida as object)) error = true;
      llamadas.push({ nombre: llamada.function.name, ms: Date.now() - inicio, error });
      mensajes.push({ role: "tool", tool_call_id: llamada.id, content: serializar(salida) });
    }
  }
  return { ok: false, texto: "", reason: "El agente se quedó usando herramientas y no llegó a contestar.", rondas: maxRondas, modelo, llamadas };
}

/**
 * El equivalente de `generateJson` sobre DeepSeek, para los caminos que ya
 * piden JSON (el coach, y todo `generateJson` si `IA_PROVEEDOR=deepseek`).
 */
export async function generarJsonDeepSeek<T>(input: {
  system: string;
  prompt: string;
  schema: GeminiSchema;
  validate: (raw: unknown) => { ok: true; value: T } | { ok: false; reason: string };
  maxTokens: number;
  tools?: FunctionDeclaration[];
  executeTool?: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  maxToolRounds?: number;
  modelo?: string;
}): Promise<{ ok: boolean; data?: T; reason?: string; model?: string; toolRounds?: number }> {
  const forma = JSON.stringify(esquemaComoEjemplo(input.schema));
  const mensajes: Mensaje[] = [
    {
      role: "system",
      content: `${input.system}\n\nResponde SIEMPRE con un único objeto json válido, sin texto alrededor, con esta forma (los valores son de ejemplo):\n${forma}`
    },
    { role: "user", content: input.prompt }
  ];
  const herramientas = (input.tools ?? []).map(aHerramientaOpenAI);
  const ejecutar = input.executeTool ?? (async () => ({ error: "Esta herramienta no está disponible." }));

  // Primero, si hay herramientas, el bucle reúne lo que necesita en texto
  // libre; luego una última llamada en modo JSON con todo eso delante.
  let contexto = mensajes;
  let rondas = 0;
  let modelo = input.modelo ?? iaDeepSeek().modelo;
  if (herramientas.length) {
    const previo = await conversar({
      mensajes: [...mensajes.slice(0, 1), { role: "user", content: `${input.prompt}\n\nPrimero usa las herramientas que necesites; luego resume en notas lo que encontraste.` }],
      herramientas,
      ejecutar,
      modelo,
      maxRondas: input.maxToolRounds ?? 4,
      maxTokens: input.maxTokens,
      pensar: false
    });
    rondas = previo.rondas;
    modelo = previo.modelo;
    if (previo.ok) contexto = [...mensajes, { role: "assistant", content: previo.texto }, { role: "user", content: "Con eso, devuelve ahora el json final." }];
  }

  for (let intento = 0; intento < 2; intento += 1) {
    const r = await llamar(
      { model: modelo, messages: contexto, max_tokens: input.maxTokens, response_format: { type: "json_object" }, thinking: { type: "disabled" } },
      TIMEOUT_LLAMADA_MS
    );
    if (!r.ok) return { ok: false, reason: r.reason, model: modelo, toolRounds: rondas };
    const texto = (r.body.choices?.[0]?.message?.content ?? "").trim();
    // La API cambia un JSON inválido por espacios: se reintenta una vez.
    if (!texto) continue;
    let raw: unknown;
    try {
      raw = JSON.parse(texto);
    } catch {
      continue;
    }
    const v = input.validate(raw);
    if (v.ok) return { ok: true, data: v.value, model: modelo, toolRounds: rondas };
    return { ok: false, reason: v.reason, model: modelo, toolRounds: rondas };
  }
  return { ok: false, reason: "DeepSeek no devolvió json válido.", model: modelo, toolRounds: rondas };
}

/** Un ejemplo de la forma pedida, para el prompt (DeepSeek no acepta esquema). */
function esquemaComoEjemplo(s: GeminiSchema): unknown {
  switch (s.type) {
    case "OBJECT":
      return Object.fromEntries(Object.entries(s.properties ?? {}).map(([k, v]) => [k, esquemaComoEjemplo(v)]));
    case "ARRAY":
      return s.items ? [esquemaComoEjemplo(s.items)] : [];
    case "STRING":
      return s.enum?.length ? s.enum.join("|") : s.description ? `<${s.description.slice(0, 60)}>` : "texto";
    case "NUMBER":
    case "INTEGER":
      return 0;
    case "BOOLEAN":
      return false;
  }
}

/** Búsqueda web de DeepSeek (`/v1/tools/search`). */
export async function buscarEnWeb(consulta: string, cuantos = 6): Promise<{ ok: true; resultados: { titulo: string; url: string; resumen: string }[] } | { ok: false; reason: string }> {
  const config = iaDeepSeek();
  if (!config.apiKey) return { ok: false, reason: "Falta DEEPSEEK_API_KEY." };
  try {
    const res = await fetch(`${config.baseUrl}/v1/tools/search`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({ query: consulta.slice(0, 400), count: Math.min(10, Math.max(1, cuantos)) }),
      signal: AbortSignal.timeout(15_000)
    });
    if (!res.ok) return { ok: false, reason: `La búsqueda respondió ${res.status}.` };
    const body = (await res.json()) as { results?: { title?: string; url?: string; snippet?: string; summary?: string }[] };
    return {
      ok: true,
      resultados: (body.results ?? [])
        .filter((r) => r.url)
        .map((r) => ({ titulo: r.title ?? r.url!, url: r.url!, resumen: (r.summary ?? r.snippet ?? "").slice(0, 600) }))
    };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "La búsqueda falló." };
  }
}

/** Lectura de una página (`/v1/tools/fetch`): DeepSeek la baja, no nuestro servidor. */
export async function leerPaginaWeb(url: string): Promise<{ ok: true; titulo: string; contenido: string } | { ok: false; reason: string }> {
  const config = iaDeepSeek();
  if (!config.apiKey) return { ok: false, reason: "Falta DEEPSEEK_API_KEY." };
  try {
    const res = await fetch(`${config.baseUrl}/v1/tools/fetch`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(20_000)
    });
    if (!res.ok) return { ok: false, reason: `La lectura respondió ${res.status}.` };
    const body = (await res.json()) as { title?: string; content?: string };
    return { ok: true, titulo: body.title ?? url, contenido: (body.content ?? "").slice(0, 12_000) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "No se pudo leer la página." };
  }
}
