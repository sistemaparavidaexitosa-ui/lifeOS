// src/lib/domain/centro/ia/sql.ts
// La primera capa de la lectura directa (spec §7.4). Puro y probado en
// tests/domain/centro-ia-sql.test.ts. La segunda capa es la propia función
// `agente_consultar` (0081) y la tercera la RLS.

export const MAX_SQL = 4000;

/** Tablas que no se leen ni por SQL: guardan secretos (llaves push, tokens). */
export const TABLAS_ILEGIBLES: readonly string[] = ["push_subscriptions", "invitations"];

const PALABRAS_PROHIBIDAS =
  /\b(insert|update|delete|merge|alter|drop|create|grant|revoke|truncate|copy|call|do|vacuum|lock|refresh|pg_sleep|dblink|lo_import|lo_export|set_config|pg_read_file|pg_ls_dir)\b/i;
const ESQUEMAS_PROHIBIDOS = /\b(auth|storage|vault|extensions|cron|net|realtime|supabase_functions|graphql|pgsodium|pg_catalog|information_schema)\s*\./i;

/**
 * Funciones que escriben o tienen efectos. Una función volátil llamada DESDE
 * un SELECT sí puede escribir aunque `agente_consultar` sea `stable`: se
 * cortan aquí. Incluye todas las RPC propias (`public.*`) y las de secuencias.
 */
const FUNCIONES_PROHIBIDAS =
  /\b(nextval|setval|accept_invitation|crear_posicion|enqueue_notification|ritual_gate|graph_[a-z_]+|agente_[a-z_]+|pg_terminate_backend|pg_cancel_backend|pg_advisory_[a-z_]+|pg_notify|txid_[a-z_]+)\s*\(/i;

/** Quita comentarios y literales de texto para que no engañen a las reglas. */
function sinRuido(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/'(?:[^']|'')*'/g, "''");
}

/** Los nombres que siguen a FROM / JOIN (sin esquema o con `public.`). */
export function tablasDeLaConsulta(sql: string): string[] {
  const limpio = sinRuido(sql);
  const nombres = new Set<string>();
  const re = /\b(?:from|join)\s+(?:only\s+)?(?:public\s*\.\s*)?"?([a-z_][a-z0-9_]*)"?/gi;
  for (const m of limpio.matchAll(re)) nombres.add(m[1]!.toLowerCase());
  // Los nombres de CTE no son tablas.
  for (const m of limpio.matchAll(/\b([a-z_][a-z0-9_]*)\s+as\s*\(/gi)) nombres.delete(m[1]!.toLowerCase());
  // Funciones en FROM (generate_series(...)) tampoco.
  for (const m of limpio.matchAll(/\b(?:from|join)\s+([a-z_][a-z0-9_]*)\s*\(/gi)) nombres.delete(m[1]!.toLowerCase());
  return [...nombres];
}

export type RevisionSql = { ok: true; sql: string; tablas: string[] } | { ok: false; reason: string };

/**
 * ¿Se puede ejecutar esta consulta?
 * @param bloqueadas tablas extra que no se pueden leer (p. ej. de un dominio apagado).
 */
export function revisarSql(entrada: unknown, bloqueadas: readonly string[] = []): RevisionSql {
  if (typeof entrada !== "string" || !entrada.trim()) return { ok: false, reason: "Falta la consulta." };
  const sql = entrada.trim().replace(/;\s*$/, "");
  if (sql.length > MAX_SQL) return { ok: false, reason: `La consulta pasa de ${MAX_SQL} caracteres.` };
  const limpio = sinRuido(sql);
  if (limpio.includes(";")) return { ok: false, reason: "Una sola sentencia, sin ';' en medio." };
  if (!/^\s*(select|with)\s/i.test(limpio)) return { ok: false, reason: "Solo se permiten SELECT (o WITH … SELECT)." };
  const palabra = limpio.match(PALABRAS_PROHIBIDAS);
  if (palabra) return { ok: false, reason: `«${palabra[1]}» no se permite en una lectura.` };
  const funcion = limpio.match(FUNCIONES_PROHIBIDAS);
  if (funcion) return { ok: false, reason: `La función «${funcion[1]}» no se puede usar en una consulta.` };
  if (ESQUEMAS_PROHIBIDOS.test(limpio)) return { ok: false, reason: "Solo se pueden leer tablas del esquema public." };
  const tablas = tablasDeLaConsulta(sql);
  const vetada = tablas.find((t) => TABLAS_ILEGIBLES.includes(t) || bloqueadas.includes(t));
  if (vetada) return { ok: false, reason: `La tabla «${vetada}» no se puede leer.` };
  return { ok: true, sql, tablas };
}
