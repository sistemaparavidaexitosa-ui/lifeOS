#!/usr/bin/env node
// scripts/sugerencias.mjs — `pnpm sugerencias`
// Vuelca las mejoras de la app que propuso la IA del Centro (sugerencias_app,
// spec §11) a docs/SUGERENCIAS_IA.md, para que Claude Code las lea.
//
// Necesita NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (en
// .env.local) y DESARROLLADOR_EMAIL: solo se leen las de esa cuenta.
//   pnpm sugerencias            → nuevas y aceptadas
//   pnpm sugerencias --todas    → también descartadas y hechas
//   pnpm sugerencias --hecha <id>   → marca una como hecha
import { writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.DESARROLLADOR_EMAIL?.trim().toLowerCase();
if (!url || !key || !email) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY o DESARROLLADOR_EMAIL (en .env.local).");
  process.exit(1);
}
const h = { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" };

async function usuario() {
  for (let pagina = 1; pagina < 20; pagina++) {
    const r = await fetch(`${url}/auth/v1/admin/users?page=${pagina}&per_page=200`, { headers: h });
    if (!r.ok) throw new Error(`auth ${r.status}`);
    const { users } = await r.json();
    const u = users.find((x) => x.email?.toLowerCase() === email);
    if (u) return u.id;
    if (users.length < 200) break;
  }
  throw new Error(`No hay usuario con ${email}.`);
}

const args = process.argv.slice(2);
const userId = await usuario();

if (args[0] === "--hecha" && args[1]) {
  const r = await fetch(`${url}/rest/v1/sugerencias_app?id=eq.${encodeURIComponent(args[1])}&user_id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...h, prefer: "return=representation" },
    body: JSON.stringify({ estado: "hecha", updated_at: new Date().toISOString() })
  });
  const filas = await r.json();
  console.log(r.ok && filas.length ? `Marcada como hecha: ${filas[0].titulo}` : `No se pudo: ${JSON.stringify(filas)}`);
  process.exit(0);
}

const estados = args.includes("--todas") ? "nueva,aceptada,descartada,hecha" : "nueva,aceptada";
const r = await fetch(`${url}/rest/v1/sugerencias_app?user_id=eq.${userId}&estado=in.(${estados})&order=created_at.desc`, { headers: h });
if (!r.ok) throw new Error(`sugerencias_app ${r.status}: ${await r.text()}`);
const filas = await r.json();

const orden = { aceptada: 0, nueva: 1, hecha: 2, descartada: 3 };
filas.sort((a, b) => orden[a.estado] - orden[b.estado] || b.created_at.localeCompare(a.created_at));
const md = [
  "# Sugerencias de la IA del Centro",
  "",
  `Generado con \`pnpm sugerencias\` el ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. No editar a mano.`,
  "",
  "La IA (DeepSeek) vive en la app y propone mejoras; **las `aceptada` las aprobó la persona** y son encargos para Claude Code.",
  "Al implementar una: `pnpm sugerencias --hecha <id>`.",
  "",
  ...(filas.length ? [] : ["_No hay sugerencias pendientes._"]),
  ...filas.flatMap((s) => [
    `## [${s.estado}] ${s.titulo}`,
    "",
    `- id: \`${s.id}\` · ${s.created_at.slice(0, 10)}`,
    "",
    s.detalle || "_(sin detalle)_",
    "",
    ...(s.evidencia && Object.keys(s.evidencia).length ? ["```json", JSON.stringify(s.evidencia, null, 2), "```", ""] : [])
  ])
].join("\n");

const destino = join(resolve(dirname(new URL(import.meta.url).pathname), ".."), "docs", "SUGERENCIAS_IA.md");
writeFileSync(destino, md);
console.log(`${filas.length} sugerencias → docs/SUGERENCIAS_IA.md`);
