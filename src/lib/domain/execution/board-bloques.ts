/**
 * BOARDS (D-215): la página de trabajo de una tarea, hecha de bloques.
 *
 * Todo lo de aquí es puro: lo usan el editor (cliente), las acciones del
 * servidor (validar lo que se guarda y lo que propone la IA) y las
 * exportaciones (CSV, Excel). Un solo saneador para las tres entradas
 * —persona, IA y base— es lo que impide que un bloque raro llegue a la
 * pantalla por un camino y no por otro.
 */

import {
  calcular,
  clave as claveCelda,
  formatoDe,
  formulaParaExcel,
  esError,
  esFormula,
  HOJA,
  rangoUsado,
  sanearHoja,
  valoresVisibles,
  type DatosHoja
} from "./hoja-calculo.ts";
import type { Celda } from "../export/xlsx.ts";

export type TipoTexto = "texto" | "titulo" | "subtitulo" | "cita" | "aviso";
export type TipoLista = "lista" | "numerada";
export type FormaGrafica = "barras" | "lineas" | "area" | "pastel";

export type Bloque =
  | { id: string; tipo: TipoTexto; texto: string }
  | { id: string; tipo: TipoLista; items: string[] }
  | { id: string; tipo: "tareas"; items: { texto: string; hecho: boolean }[] }
  | { id: string; tipo: "separador" }
  | { id: string; tipo: "tabla"; titulo: string; columnas: string[]; filas: string[][] }
  | { id: string; tipo: "grafica"; titulo: string; forma: FormaGrafica; columnas: string[]; filas: string[][] }
  /** Una foto subida (bucket `board-images`). `ancho` en % de la página; `proporcion` = ancho/alto. */
  | { id: string; tipo: "imagen"; ruta: string; ancho: number; proporcion: number; pie: string }
  /** Un lienzo libre (D-216): cajas, notas, textos e imágenes unidos por flechas. */
  | { id: string; tipo: "pizarra"; titulo: string; alto: number; elementos: Elemento[]; flechas: Flecha[] }
  /** Una hoja de cálculo con fórmulas (D-217). */
  | ({ id: string; tipo: "hoja"; titulo: string } & DatosHoja);

export type FormaElemento = "caja" | "redonda" | "elipse" | "rombo" | "nota" | "texto" | "imagen";
export type ColorElemento = "neutro" | "amarillo" | "verde" | "azul" | "rosa" | "morado" | "naranja";

/** Algo puesto en una pizarra. Coordenadas lógicas: la pizarra mide ANCHO_PIZARRA de ancho. */
export interface Elemento {
  id: string;
  forma: FormaElemento;
  x: number;
  y: number;
  w: number;
  h: number;
  texto: string;
  color: ColorElemento;
  /** Solo `imagen`. */
  ruta?: string;
}

export interface Flecha {
  id: string;
  de: string;
  a: string;
  punta: "fin" | "ambas" | "ninguna";
  texto: string;
}

export type TipoBloque = Bloque["tipo"];

export const LIMITES = {
  bloques: 300,
  texto: 10_000,
  items: 200,
  columnas: 30,
  filas: 500,
  celda: 2_000,
  titulo: 200,
  elementos: 200,
  flechas: 300
} as const;

export const ANCHO_PIZARRA = 1000;
export const ALTO_PIZARRA = { min: 200, max: 2400, inicial: 520 } as const;
export const FORMAS_ELEMENTO: readonly FormaElemento[] = ["caja", "redonda", "elipse", "rombo", "nota", "texto", "imagen"];
export const COLORES_ELEMENTO: readonly ColorElemento[] = ["neutro", "amarillo", "verde", "azul", "rosa", "morado", "naranja"];

const TIPOS_TEXTO: readonly TipoTexto[] = ["texto", "titulo", "subtitulo", "cita", "aviso"];
const FORMAS: readonly FormaGrafica[] = ["barras", "lineas", "area", "pastel"];

export const NOMBRE_TIPO: Record<TipoBloque, string> = {
  texto: "Texto",
  titulo: "Título",
  subtitulo: "Subtítulo",
  cita: "Cita",
  aviso: "Destacado",
  lista: "Lista",
  numerada: "Lista numerada",
  tareas: "Casillas",
  separador: "Separador",
  tabla: "Tabla",
  grafica: "Gráfica",
  imagen: "Imagen",
  pizarra: "Pizarra",
  hoja: "Hoja de cálculo"
};

export const NOMBRE_FORMA: Record<FormaGrafica, string> = {
  barras: "Barras",
  lineas: "Líneas",
  area: "Área",
  pastel: "Pastel"
};

export function esTipoTexto(t: TipoBloque): t is TipoTexto {
  return (TIPOS_TEXTO as readonly string[]).includes(t);
}

export function nuevoId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Un bloque recién insertado, listo para escribir. */
/** Los tipos que nacen vacíos (una imagen nace de una foto subida, no de aquí). */
export type TipoCreable = Exclude<TipoBloque, "imagen">;

export function bloqueVacio(tipo: TipoCreable, id: string = nuevoId()): Bloque {
  switch (tipo) {
    case "pizarra":
      return { id, tipo, titulo: "", alto: ALTO_PIZARRA.inicial, elementos: [], flechas: [] };
    case "hoja":
      return { id, tipo, titulo: "", columnas: HOJA.columnasIniciales, filas: HOJA.filasIniciales, celdas: {}, estilos: {}, anchos: [] };
    case "lista":
    case "numerada":
      return { id, tipo, items: [""] };
    case "tareas":
      return { id, tipo, items: [{ texto: "", hecho: false }] };
    case "separador":
      return { id, tipo };
    case "tabla":
      return { id, tipo, titulo: "", columnas: ["Nombre", "Detalle", "Estado"], filas: [["", "", ""], ["", "", ""]] };
    case "grafica":
      return {
        id,
        tipo,
        titulo: "",
        forma: "barras",
        columnas: ["Concepto", "Valor"],
        filas: [["A", "3"], ["B", "5"], ["C", "2"]]
      };
    default:
      return { id, tipo, texto: "" };
  }
}

// ── Saneado ──────────────────────────────────────────────────────────────────

function cadena(v: unknown, max: number): string {
  if (typeof v === "number" && Number.isFinite(v)) return String(v).slice(0, max);
  if (typeof v !== "string") return "";
  return v.replace(/\r\n?/g, "\n").slice(0, max);
}

function cadenas(v: unknown, maxItems: number, maxLargo: number): string[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, maxItems).map((x) => cadena(x, maxLargo));
}

/** Columnas y filas rectangulares, recortadas a los límites. */
function rejilla(columnasRaw: unknown, filasRaw: unknown): { columnas: string[]; filas: string[][] } {
  let columnas = cadenas(columnasRaw, LIMITES.columnas, LIMITES.titulo).map((c) => c.replace(/\n/g, " "));
  const filasCrudas = Array.isArray(filasRaw) ? filasRaw.slice(0, LIMITES.filas) : [];
  const filas = filasCrudas.map((f) => cadenas(f, LIMITES.columnas, LIMITES.celda));
  const ancho = Math.max(columnas.length, ...filas.map((f) => f.length), 1);
  while (columnas.length < ancho) columnas = [...columnas, `Columna ${columnas.length + 1}`];
  return { columnas, filas: filas.map((f) => (f.length < ancho ? [...f, ...Array<string>(ancho - f.length).fill("")] : f)) };
}

/**
 * Convierte lo que sea (la base, el cliente, la IA) en bloques válidos.
 *
 * Tolerante a propósito con lo que manda la IA: un `tipo` en inglés o una
 * lista de casillas como textos sueltos se entienden; lo que no se entiende se
 * descarta, nunca lanza. Los ids repetidos o ausentes se rehacen: el editor
 * depende de que sean únicos.
 */
export function sanearBloques(raw: unknown, crearId: () => string = nuevoId): Bloque[] {
  if (!Array.isArray(raw)) return [];
  crearIdGlobal = crearId;
  const vistos = new Set<string>();
  const out: Bloque[] = [];
  for (const item of raw.slice(0, LIMITES.bloques)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const tipo = normalizarTipo(o.tipo ?? o.type);
    if (!tipo) continue;
    let id = typeof o.id === "string" && o.id.length > 0 && o.id.length <= 64 ? o.id : "";
    if (!id || vistos.has(id)) id = crearId();
    vistos.add(id);
    const b = sanearUno(id, tipo, o);
    if (b) out.push(b);
  }
  return out;
}

const ALIAS: Record<string, TipoBloque> = {
  text: "texto",
  paragraph: "texto",
  parrafo: "texto",
  párrafo: "texto",
  heading: "titulo",
  h1: "titulo",
  título: "titulo",
  subheading: "subtitulo",
  h2: "subtitulo",
  h3: "subtitulo",
  subtítulo: "subtitulo",
  quote: "cita",
  callout: "aviso",
  destacado: "aviso",
  bullets: "lista",
  list: "lista",
  numbered: "numerada",
  todo: "tareas",
  checklist: "tareas",
  casillas: "tareas",
  divider: "separador",
  table: "tabla",
  chart: "grafica",
  gráfica: "grafica",
  image: "imagen",
  whiteboard: "pizarra",
  diagrama: "pizarra",
  diagram: "pizarra",
  spreadsheet: "hoja",
  sheet: "hoja",
  excel: "hoja",
  "hoja de cálculo": "hoja",
  "hoja de calculo": "hoja",
  "hoja_calculo": "hoja"
};

function normalizarTipo(v: unknown): TipoBloque | null {
  if (typeof v !== "string") return null;
  const k = v.trim().toLowerCase();
  if (k in NOMBRE_TIPO) return k as TipoBloque;
  return ALIAS[k] ?? null;
}

function sanearUno(id: string, tipo: TipoBloque, o: Record<string, unknown>): Bloque | null {
  if (esTipoTexto(tipo)) return { id, tipo, texto: cadena(o.texto ?? o.text, LIMITES.texto) };
  switch (tipo) {
    case "lista":
    case "numerada": {
      const items = cadenas(o.items, LIMITES.items, LIMITES.celda);
      return { id, tipo, items: items.length ? items : [""] };
    }
    case "tareas": {
      const crudos = Array.isArray(o.items) ? o.items.slice(0, LIMITES.items) : [];
      const items = crudos.map((x) =>
        x && typeof x === "object"
          ? { texto: cadena((x as Record<string, unknown>).texto ?? (x as Record<string, unknown>).text, LIMITES.celda), hecho: (x as Record<string, unknown>).hecho === true }
          : { texto: cadena(x, LIMITES.celda), hecho: false }
      );
      return { id, tipo, items: items.length ? items : [{ texto: "", hecho: false }] };
    }
    case "separador":
      return { id, tipo };
    case "tabla": {
      const { columnas, filas } = rejilla(o.columnas ?? o.columns, o.filas ?? o.rows);
      return { id, tipo, titulo: cadena(o.titulo ?? o.title, LIMITES.titulo), columnas, filas };
    }
    case "grafica": {
      const { columnas, filas } = rejilla(o.columnas ?? o.columns, o.filas ?? o.rows);
      const forma = typeof o.forma === "string" && (FORMAS as readonly string[]).includes(o.forma) ? (o.forma as FormaGrafica) : "barras";
      // Una gráfica necesita al menos etiqueta + una serie.
      const cols = columnas.length >= 2 ? columnas : [...columnas, "Valor"];
      return {
        id,
        tipo,
        titulo: cadena(o.titulo ?? o.title, LIMITES.titulo),
        forma,
        columnas: cols,
        filas: filas.map((f) => (f.length < cols.length ? [...f, ""] : f))
      };
    }
    case "imagen": {
      const ruta = rutaValida(o.ruta);
      if (!ruta) return null;
      return {
        id,
        tipo,
        ruta,
        ancho: limitar(numeroCrudo(o.ancho) ?? 100, 15, 100),
        proporcion: limitar(numeroCrudo(o.proporcion) ?? 1.5, 0.1, 10),
        pie: cadena(o.pie, LIMITES.titulo)
      };
    }
    case "pizarra":
      return sanearPizarra(id, o, crearIdGlobal);
    case "hoja":
      return { id, tipo, titulo: cadena(o.titulo ?? o.title, LIMITES.titulo), ...sanearHoja(o) };
  }
  return null;
}

// ── Pizarra ──────────────────────────────────────────────────────────────────

/** `{board_id}/{archivo}`: lo único que puede ser la ruta de una imagen. */
const RUTA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]{1,120}$/i;
function rutaValida(v: unknown): string | null {
  return typeof v === "string" && RUTA.test(v) && !v.includes("..") ? v : null;
}

function numeroCrudo(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function limitar(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

let crearIdGlobal: () => string = nuevoId;

const TAM_INICIAL: Record<FormaElemento, { w: number; h: number }> = {
  caja: { w: 200, h: 90 },
  redonda: { w: 200, h: 90 },
  elipse: { w: 200, h: 110 },
  rombo: { w: 200, h: 130 },
  nota: { w: 180, h: 160 },
  texto: { w: 240, h: 50 },
  imagen: { w: 260, h: 180 }
};

export function elementoNuevo(forma: FormaElemento, x: number, y: number, id: string = nuevoId()): Elemento {
  const t = TAM_INICIAL[forma];
  return { id, forma, x, y, w: t.w, h: t.h, texto: "", color: forma === "nota" ? "amarillo" : "neutro" };
}

function sanearPizarra(id: string, o: Record<string, unknown>, crearId: () => string): Bloque {
  const vistos = new Set<string>();
  const crudos = Array.isArray(o.elementos) ? o.elementos.slice(0, LIMITES.elementos) : [];
  const elementos: Elemento[] = [];
  const sinSitio: Elemento[] = [];
  // La IA puede nombrar los elementos con ids propios ("1", "inicio"): se
  // conservan si son únicos, para que sus flechas sigan apuntando bien.
  for (const c of crudos) {
    if (!c || typeof c !== "object") continue;
    const e = c as Record<string, unknown>;
    const forma = (FORMAS_ELEMENTO as readonly string[]).includes(String(e.forma)) ? (e.forma as FormaElemento) : "caja";
    let ruta: string | undefined;
    if (forma === "imagen") {
      const r = rutaValida(e.ruta);
      if (!r) continue;
      ruta = r;
    }
    let eid = typeof e.id === "string" && e.id.length > 0 && e.id.length <= 64 ? e.id : typeof e.id === "number" ? String(e.id) : "";
    if (!eid || vistos.has(eid)) eid = crearId();
    vistos.add(eid);
    const t = TAM_INICIAL[forma];
    const w = limitar(numeroCrudo(e.w) ?? t.w, 40, ANCHO_PIZARRA);
    const h = limitar(numeroCrudo(e.h) ?? t.h, 30, ALTO_PIZARRA.max);
    const x = numeroCrudo(e.x);
    const y = numeroCrudo(e.y);
    const color = (COLORES_ELEMENTO as readonly string[]).includes(String(e.color)) ? (e.color as ColorElemento) : forma === "nota" ? "amarillo" : "neutro";
    const el: Elemento = {
      id: eid,
      forma,
      x: x === null ? 0 : limitar(x, 0, ANCHO_PIZARRA - w),
      y: y === null ? 0 : limitar(y, 0, ALTO_PIZARRA.max - h),
      w,
      h,
      texto: cadena(e.texto ?? e.text, 1000),
      color,
      ...(ruta ? { ruta } : {})
    };
    elementos.push(el);
    if (x === null || y === null) sinSitio.push(el);
  }
  acomodar(sinSitio, elementos);

  const ids = new Set(elementos.map((e) => e.id));
  const flechasCrudas = Array.isArray(o.flechas) ? o.flechas.slice(0, LIMITES.flechas) : [];
  const flechas: Flecha[] = [];
  const pares = new Set<string>();
  const idsFlecha = new Set<string>();
  for (const c of flechasCrudas) {
    if (!c || typeof c !== "object") continue;
    const f = c as Record<string, unknown>;
    const de = String(f.de ?? f.from ?? "");
    const a = String(f.a ?? f.to ?? "");
    if (!ids.has(de) || !ids.has(a) || de === a || pares.has(`${de}>${a}`)) continue;
    pares.add(`${de}>${a}`);
    let fid = typeof f.id === "string" && f.id && f.id.length <= 64 ? f.id : "";
    if (!fid || idsFlecha.has(fid)) fid = crearId();
    idsFlecha.add(fid);
    const punta = f.punta === "ambas" || f.punta === "ninguna" ? f.punta : "fin";
    flechas.push({ id: fid, de, a, punta, texto: cadena(f.texto, 80).replace(/\n/g, " ") });
  }

  const fondo = elementos.reduce((m, e) => Math.max(m, e.y + e.h), 0);
  const alto = limitar(Math.max(numeroCrudo(o.alto) ?? ALTO_PIZARRA.inicial, fondo + 40), ALTO_PIZARRA.min, ALTO_PIZARRA.max);
  return { id, tipo: "pizarra", titulo: cadena(o.titulo ?? o.title, LIMITES.titulo), alto, elementos, flechas };
}

/**
 * Da sitio a los elementos que llegaron sin coordenadas (la IA a veces no
 * las pone): en rejilla de 3 por fila, debajo de lo que ya tiene sitio.
 */
function acomodar(sinSitio: Elemento[], todos: Elemento[]) {
  if (!sinSitio.length) return;
  const conSitio = todos.filter((e) => !sinSitio.includes(e));
  let y0 = conSitio.reduce((m, e) => Math.max(m, e.y + e.h), 0) + (conSitio.length ? 60 : 40);
  const columnas = 3;
  const paso = ANCHO_PIZARRA / columnas;
  sinSitio.forEach((e, i) => {
    const col = i % columnas;
    if (i > 0 && col === 0) y0 += 200;
    e.x = Math.round(col * paso + (paso - e.w) / 2);
    e.y = Math.round(y0);
  });
}

/** El punto del borde de `e` en la dirección de (hx, hy), mirando desde su centro. */
export function puntoDeBorde(e: Elemento, hx: number, hy: number): { x: number; y: number } {
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  const dx = hx - cx;
  const dy = hy - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const rx = e.w / 2;
  const ry = e.h / 2;
  let t: number;
  if (e.forma === "elipse") t = 1 / Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2);
  else if (e.forma === "rombo") t = 1 / (Math.abs(dx) / rx + Math.abs(dy) / ry);
  else t = Math.min(dx ? rx / Math.abs(dx) : Infinity, dy ? ry / Math.abs(dy) : Infinity);
  return { x: cx + dx * t, y: cy + dy * t };
}

/** Los extremos de una flecha entre dos elementos: de borde a borde. */
export function extremosDeFlecha(de: Elemento, a: Elemento): { x1: number; y1: number; x2: number; y2: number } {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const cd = { x: de.x + de.w / 2, y: de.y + de.h / 2 };
  const p1 = puntoDeBorde(de, ca.x, ca.y);
  const p2 = puntoDeBorde(a, cd.x, cd.y);
  return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
}

// ── Números y gráficas ───────────────────────────────────────────────────────

/**
 * Lee un número escrito como lo escribe una persona: «1,200», «$3.5», «45 %»,
 * «1.234,5» (coma decimal). `null` si la celda no es un número.
 */
export function numero(celda: string): number | null {
  let s = celda.trim().replace(/[\s$€£%]/g, "");
  if (!s || !/^[-+]?[\d.,]+$/.test(s)) return null;
  const comas = (s.match(/,/g) ?? []).length;
  const puntos = (s.match(/\./g) ?? []).length;
  if (comas && puntos) {
    // El último separador es el decimal.
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (comas === 1 && !/,\d{3}$/.test(s)) {
    s = s.replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface DatosGrafica {
  /** Una fila por etiqueta: `{ etiqueta, s0, s1, … }` (lo que pide recharts). */
  puntos: Record<string, string | number>[];
  series: { clave: string; nombre: string }[];
}

/** Columna 0 = etiquetas; el resto = series (las celdas vacías o no numéricas cuentan 0). */
export function datosDeGrafica(columnas: string[], filas: string[][]): DatosGrafica {
  const series = columnas.slice(1).map((nombre, i) => ({ clave: `s${i}`, nombre: nombre.trim() || `Serie ${i + 1}` }));
  const puntos = filas
    .filter((f) => f.some((c) => c.trim() !== ""))
    .map((f) => {
      const p: Record<string, string | number> = { etiqueta: f[0]?.trim() ?? "" };
      series.forEach((s, i) => {
        p[s.clave] = numero(f[i + 1] ?? "") ?? 0;
      });
      return p;
    });
  return { puntos, series };
}

/** Máximo de series con color propio (paleta categórica validada). */
export const MAX_SERIES = 8;

// ── Texto plano (contexto para la IA, búsqueda) ──────────────────────────────

export function textoPlanoDeBloque(b: Bloque): string {
  switch (b.tipo) {
    case "lista":
      return b.items.map((i) => `- ${i}`).join("\n");
    case "numerada":
      return b.items.map((i, n) => `${n + 1}. ${i}`).join("\n");
    case "tareas":
      return b.items.map((i) => `[${i.hecho ? "x" : " "}] ${i.texto}`).join("\n");
    case "separador":
      return "---";
    case "imagen":
      return b.pie.trim() ? `[Imagen: ${b.pie.trim()}]` : "[Imagen]";
    case "pizarra": {
      const nombre = new Map(b.elementos.map((e) => [e.id, e.texto.trim() || (e.forma === "imagen" ? "imagen" : "…")]));
      return [
        `[Pizarra${b.titulo.trim() ? `: ${b.titulo.trim()}` : ""}]`,
        ...b.elementos.filter((e) => e.texto.trim()).map((e) => `- ${e.texto.trim().replace(/\n/g, " ")}`),
        ...b.flechas.map((f) => `${nombre.get(f.de)} ${f.punta === "ambas" ? "↔" : f.punta === "ninguna" ? "—" : "→"} ${nombre.get(f.a)}${f.texto ? ` (${f.texto})` : ""}`)
      ].join("\n");
    }
    case "tabla":
    case "grafica":
      return [b.titulo, b.columnas.join(" | "), ...b.filas.map((f) => f.join(" | "))].filter(Boolean).join("\n");
    case "hoja":
      return [b.titulo, ...valoresVisibles(b).map((f) => f.join(" | "))].filter(Boolean).join("\n");
    case "titulo":
      return `# ${b.texto}`;
    case "subtitulo":
      return `## ${b.texto}`;
    case "cita":
      return `> ${b.texto}`;
    default:
      return b.texto;
  }
}

export function textoPlanoDelBoard(bloques: Bloque[], max = 6000): string {
  const t = bloques.map(textoPlanoDeBloque).filter((x) => x.trim()).join("\n\n");
  return t.length > max ? `${t.slice(0, max)}\n…` : t;
}

// ── Exportar ─────────────────────────────────────────────────────────────────

export interface TablaExportable {
  nombre: string;
  columnas: string[];
  filas: string[][];
}

/** Las tablas y los datos de las gráficas, en orden, con un nombre cada una. */
export function tablasDelBoard(bloques: Bloque[]): TablaExportable[] {
  const out: TablaExportable[] = [];
  let ultimoTitulo = "";
  for (const b of bloques) {
    if ((b.tipo === "titulo" || b.tipo === "subtitulo") && b.texto.trim()) ultimoTitulo = b.texto.trim();
    if (b.tipo === "tabla" || b.tipo === "grafica") {
      const base = b.titulo.trim() || ultimoTitulo || (b.tipo === "tabla" ? "Tabla" : "Gráfica");
      out.push({ nombre: base, columnas: b.columnas, filas: b.filas.filter((f) => f.some((c) => c.trim())) });
    }
    if (b.tipo === "hoja") {
      // La primera fila hace de encabezado; los valores ya calculados.
      const [cabeza = [], ...resto] = valoresVisibles(b);
      out.push({ nombre: b.titulo.trim() || ultimoTitulo || "Hoja", columnas: cabeza, filas: resto });
    }
  }
  return out;
}

function campoCsv(v: string): string {
  return /[",\n\r;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function aCsv(filas: string[][]): string {
  return filas.map((f) => f.map(campoCsv).join(",")).join("\r\n");
}

/**
 * El board como CSV. Una sola tabla sale tal cual; varias, una debajo de otra
 * con su nombre encima; sin tablas, el texto en una columna. Empieza con BOM
 * para que Excel lea bien los acentos.
 */
export function boardACsv(bloques: Bloque[]): string {
  const tablas = tablasDelBoard(bloques);
  let filas: string[][];
  const unica = tablas.length === 1 ? tablas[0] : undefined;
  if (unica) filas = [unica.columnas, ...unica.filas];
  else if (tablas.length > 1) {
    filas = [];
    tablas.forEach((t, i) => {
      if (i > 0) filas.push([]);
      filas.push([t.nombre], t.columnas, ...t.filas);
    });
  } else {
    filas = [["Contenido"], ...lineasDelBoard(bloques).map((l) => [l])];
  }
  return `﻿${aCsv(filas)}`;
}

/** El board como líneas de texto (la hoja «Board» del Excel, el CSV sin tablas). */
export function lineasDelBoard(bloques: Bloque[]): string[] {
  const out: string[] = [];
  for (const b of bloques) {
    if (b.tipo === "tabla" || b.tipo === "grafica" || b.tipo === "hoja") continue;
    const t = textoPlanoDeBloque(b);
    if (t.trim()) out.push(...t.split("\n"));
  }
  return out;
}

/** Un nombre de archivo seguro a partir del título del board. */
export function nombreDeArchivo(titulo: string, extension: string): string {
  const base = titulo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 _-]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "board"}.${extension}`;
}

/** Una celda para Excel: número si se lee como número (sin perder ceros a la izquierda). */
export function celdaExcel(v: string): string | number {
  const t = v.trim();
  if (/^[-+]?0\d/.test(t)) return v;
  const n = numero(t);
  return n === null ? v : n;
}

/**
 * Las hojas del Excel: «Board» con todo el contenido en orden (el texto línea
 * a línea y cada tabla en su sitio) y una hoja más por cada tabla o gráfica.
 */
export function boardAHojas(titulo: string, bloques: Bloque[]): { nombre: string; filas: Celda[][]; negritas: number[]; anchos?: number[] }[] {
  const general: Celda[][] = [[titulo]];
  const negritas = [0];
  general.push([]);
  for (const b of bloques) {
    if (b.tipo === "tabla" || b.tipo === "grafica") {
      if (b.titulo.trim()) {
        negritas.push(general.length);
        general.push([b.titulo]);
      }
      negritas.push(general.length);
      general.push(b.columnas);
      for (const f of b.filas) if (f.some((c) => c.trim())) general.push(f.map(celdaExcel));
      general.push([]);
      continue;
    }
    if (b.tipo === "hoja") {
      // En «Board», los valores; las fórmulas viven en la hoja propia.
      if (b.titulo.trim()) {
        negritas.push(general.length);
        general.push([b.titulo]);
      }
      for (const f of hojaAExcel(b)) general.push(f.map((c) => (c && typeof c === "object" ? { ...c, f: undefined } : c)));
      general.push([]);
      continue;
    }
    if (b.tipo === "titulo" || b.tipo === "subtitulo") negritas.push(general.length);
    const t = textoPlanoDeBloque(b);
    if (t.trim()) for (const l of t.split("\n")) general.push([l]);
  }
  const hojas: { nombre: string; filas: Celda[][]; negritas: number[]; anchos?: number[] }[] = [{ nombre: "Board", filas: general, negritas }];
  let ultimoTitulo = "";
  for (const b of bloques) {
    if ((b.tipo === "titulo" || b.tipo === "subtitulo") && b.texto.trim()) ultimoTitulo = b.texto.trim();
    if (b.tipo === "tabla" || b.tipo === "grafica") {
      const nombre = b.titulo.trim() || ultimoTitulo || (b.tipo === "tabla" ? "Tabla" : "Gráfica");
      hojas.push({ nombre, filas: [b.columnas, ...b.filas.filter((f) => f.some((c) => c.trim())).map((f) => f.map(celdaExcel))], negritas: [0] });
    }
    if (b.tipo === "hoja") {
      // Misma posición de celdas que en el board: las fórmulas siguen apuntando bien.
      hojas.push({
        nombre: b.titulo.trim() || ultimoTitulo || "Hoja",
        filas: hojaAExcel(b),
        negritas: [],
        anchos: Array.from({ length: rangoUsado(b).columnas }, (_, i) => Math.round((b.anchos[i] ?? HOJA.anchoInicial) / 7))
      });
    }
  }
  return hojas;
}

/** Una hoja de cálculo celda a celda para el .xlsx: fórmula (en inglés) + valor ya calculado + formato. */
export function hojaAExcel(h: DatosHoja): Celda[][] {
  const calc = calcular(h);
  const { columnas, filas } = rangoUsado(h);
  const out: Celda[][] = [];
  for (let r = 0; r < filas; r++) {
    const fila: Celda[] = [];
    for (let c = 0; c < columnas; c++) {
      const k = claveCelda(c, r);
      const crudo = h.celdas[k];
      if (crudo === undefined) {
        fila.push(null);
        continue;
      }
      const v = calc.valor(c, r);
      const estilo = h.estilos[k];
      fila.push({
        v: esError(v) ? null : v,
        error: esError(v) ? v.error : undefined,
        f: esFormula(crudo) ? formulaParaExcel(crudo) : undefined,
        b: estilo?.b,
        formato: formatoDe(crudo, estilo) ?? undefined
      });
    }
    out.push(fila);
  }
  return out;
}
