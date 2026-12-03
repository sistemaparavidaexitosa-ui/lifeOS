// src/lib/centro/ia/manual.ts
// El manual de la app (scripts/manual-app.mjs), leído en runtime. SERVIDOR.
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface ManualApp {
  generado: string;
  commit: string | null;
  rutas: { ruta: string; tipo: "api" | "pantalla"; archivo: string }[];
  variables: string[];
  decisiones: string[];
  codigo_sin_usar: string[];
}

let cache: ManualApp | null | undefined;

export async function leerManual(): Promise<ManualApp | null> {
  if (cache !== undefined) return cache;
  try {
    cache = JSON.parse(await readFile(join(process.cwd(), ".generated", "manual-app.json"), "utf8")) as ManualApp;
  } catch {
    cache = null;
  }
  return cache;
}

/** Una parte del manual. De las variables solo se dice SI están puestas, nunca su valor. */
export async function parteDelManual(parte: string | undefined): Promise<unknown> {
  const m = await leerManual();
  if (!m) return { error: "El manual no está generado en este despliegue (corre `pnpm manual`)." };
  const variables = m.variables.map((v) => ({ nombre: v, puesta: !!process.env[v]?.trim() }));
  switch (parte) {
    case "rutas":
      return { generado: m.generado, rutas: m.rutas };
    case "variables":
      return { variables };
    case "decisiones":
      return { decisiones: m.decisiones };
    case "codigo_sin_usar":
      return { nota: "Candidatos por análisis de imports: verificar antes de borrar.", archivos: m.codigo_sin_usar };
    default:
      return { generado: m.generado, commit: m.commit, rutas: m.rutas.map((r) => r.ruta), variables, decisiones: m.decisiones.slice(-40), codigo_sin_usar: m.codigo_sin_usar };
  }
}
