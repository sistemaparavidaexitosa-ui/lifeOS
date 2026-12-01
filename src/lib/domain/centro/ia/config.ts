// src/lib/domain/centro/ia/config.ts
// La configuración de la IA del Centro sobre DeepSeek. Pura: recibe el
// entorno, no lo lee. Probada en tests/domain/centro-ia-config.test.ts.

// Verificados en api-docs.deepseek.com el 2026-12-01.
export const MODELO_POR_DEFECTO = "deepseek-flash";
export const MODELO_PROFUNDO_POR_DEFECTO = "deepseek-v4-pro";

export interface ConfigIaDeepSeek {
  /** El agente nuevo está encendido Y tiene llave. */
  activa: boolean;
  apiKey: string | null;
  baseUrl: string;
  /** El de los turnos: rápido y barato. */
  modelo: string;
  /** El del coach y el modo desarrollador: piensa más. */
  modeloProfundo: string;
  /** En minúsculas. `null` = nadie tiene modo desarrollador. */
  desarrolladorEmail: string | null;
  /** Por qué no está activa, para el log. */
  motivo: string | null;
}

type Entorno = Record<string, string | undefined>;

function limpio(v: string | undefined): string | null {
  const t = v?.trim();
  return t ? t : null;
}

export function resolverIaDeepSeek(env: Entorno): ConfigIaDeepSeek {
  const encendida = ["1", "true", "on", "si", "sí"].includes((env.CENTRO_IA_DEEPSEEK ?? "").trim().toLowerCase());
  const apiKey = limpio(env.DEEPSEEK_API_KEY);
  const modelo = limpio(env.DEEPSEEK_MODEL) ?? MODELO_POR_DEFECTO;
  return {
    activa: encendida && apiKey !== null,
    apiKey,
    baseUrl: (limpio(env.DEEPSEEK_BASE_URL) ?? "https://api.deepseek.com").replace(/\/+$/, ""),
    modelo,
    modeloProfundo: limpio(env.DEEPSEEK_MODEL_PROFUNDO) ?? MODELO_PROFUNDO_POR_DEFECTO,
    desarrolladorEmail: limpio(env.DESARROLLADOR_EMAIL)?.toLowerCase() ?? null,
    motivo: !encendida ? "CENTRO_IA_DEEPSEEK está apagada." : apiKey === null ? "Falta DEEPSEEK_API_KEY." : null
  };
}

export function esDesarrollador(config: Pick<ConfigIaDeepSeek, "desarrolladorEmail">, email: string | null | undefined): boolean {
  return !!config.desarrolladorEmail && !!email && email.trim().toLowerCase() === config.desarrolladorEmail;
}
