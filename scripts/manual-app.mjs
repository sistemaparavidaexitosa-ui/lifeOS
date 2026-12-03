#!/usr/bin/env node
// scripts/manual-app.mjs
// El manual de la app para la IA del Centro (spec §11). Corre en `prebuild`:
// cada despliegue lo regenera, así nunca describe una app que ya no existe.
// Salida: .generated/manual-app.json (no se commitea).
//
// Sin dependencias: el «código sin usar» es un análisis de imports a mano
// (alias `@/` y rutas relativas). Es aproximado a propósito: lo que reporta es
// un CANDIDATO que la IA le propone a la persona y Claude verifica, nunca algo
// que se borre solo.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, dirname, resolve, extname } from "node:path";

const RAIZ = resolve(dirname(new URL(import.meta.url).pathname), "..");
const SRC = join(RAIZ, "src");

function archivos(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const s = statSync(p);
    if (s.isDirectory()) out.push(...archivos(p));
    else if (/\.(ts|tsx|mjs|js)$/.test(n) && !n.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const todos = archivos(SRC);
const rel = (p) => relative(RAIZ, p).replaceAll("\\", "/");

// --- Rutas -------------------------------------------------------------------
function rutaDe(p) {
  const r = rel(p).replace(/^src\/app/, "").replace(/\/(page|route)\.(tsx|ts)$/, "");
  return (r.split("/").filter((s) => s && !/^\(.*\)$/.test(s)).join("/") || "").replace(/^/, "/");
}
const rutas = todos
  .filter((p) => /src\/app\/.*\/(page|route)\.(tsx|ts)$|src\/app\/(page|route)\.(tsx|ts)$/.test(rel(p)))
  .map((p) => ({ ruta: rutaDe(p), tipo: /route\.ts$/.test(p) ? "api" : "pantalla", archivo: rel(p) }))
  .sort((a, b) => a.ruta.localeCompare(b.ruta));

// --- Variables de entorno ------------------------------------------------------
const variables = new Set();
for (const p of todos) {
  for (const m of readFileSync(p, "utf8").matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) variables.add(m[1]);
}

// --- Decisiones ---------------------------------------------------------------
const decisiones = [];
const dec = join(RAIZ, "docs", "DECISIONS.md");
if (existsSync(dec)) {
  for (const linea of readFileSync(dec, "utf8").split("\n")) {
    const m = linea.match(/^- \*\*(D-\d+)\s*[·:]?\s*(.*?)\*\*/);
    if (m) decisiones.push(`${m[1]} ${m[2]}`.slice(0, 160));
  }
}

// --- Código sin usar ------------------------------------------------------------
const ENTRADAS = /\/(page|layout|route|loading|error|not-found|template|default|global-error|opengraph-image|icon|manifest|sitemap|robots)\.(tsx|ts)$|\/middleware\.ts$|\/instrumentation\.ts$/;
const importado = new Set();
function resolverImport(desde, spec) {
  let base;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(desde), spec);
  else return null;
  const candidatos = extname(base) ? [base] : [`${base}.ts`, `${base}.tsx`, `${base}.mjs`, `${base}.js`, join(base, "index.ts"), join(base, "index.tsx")];
  return candidatos.find((c) => existsSync(c)) ?? null;
}
for (const p of todos) {
  const texto = readFileSync(p, "utf8");
  for (const m of texto.matchAll(/(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g)) {
    const spec = m[1] ?? m[2] ?? m[3];
    const r = resolverImport(p, spec);
    if (r) importado.add(r);
  }
}
const sinUsar = todos
  .filter((p) => !ENTRADAS.test(rel(p)) && !importado.has(p) && !rel(p).startsWith("src/types/"))
  .map(rel)
  .sort();

const manual = {
  generado: new Date().toISOString(),
  commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
  rutas,
  variables: [...variables].sort(),
  decisiones,
  codigo_sin_usar: sinUsar
};

mkdirSync(join(RAIZ, ".generated"), { recursive: true });
writeFileSync(join(RAIZ, ".generated", "manual-app.json"), JSON.stringify(manual));
console.log(`[manual-app] ${rutas.length} rutas, ${variables.size} variables, ${decisiones.length} decisiones, ${sinUsar.length} archivos sin usar.`);
