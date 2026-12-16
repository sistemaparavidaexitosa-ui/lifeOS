/**
 * BOARDS (D-215): la página de trabajo de una tarea, hecha de bloques.
 *
 * Todo lo de aquí es puro: lo usan el editor (cliente), las acciones del
 * servidor (validar lo que se guarda y lo que propone la IA) y las
 * exportaciones (CSV, Excel). Un solo saneador para las tres entradas
 * —persona, IA y base— es lo que impide que un bloque raro llegue a la
 * pantalla por un camino y no por otro.
 */

export type TipoTexto = "texto" | "titulo" | "subtitulo" | "cita" | "aviso";
export type TipoLista = "lista" | "numerada";
export type FormaGrafica = "barras" | "lineas" | "area" | "pastel";

export type Bloque =
  | { id: string; tipo: TipoTexto; texto: string }
  | { id: string; tipo: TipoLista; items: string[] }
  | { id: string; tipo: "tareas"; items: { texto: string; hecho: boolean }[] }
  | { id: string; tipo: "separador" }
  | { id: string; tipo: "tabla"; titulo: string; columnas: string[]; filas: string[][] }
  | { id: string; tipo: "grafica"; titulo: string; forma: FormaGrafica; columnas: string[]; filas: string[][] };

export type TipoBloque = Bloque["tipo"];

export const LIMITES = {
  bloques: 300,
  texto: 10_000,
  items: 200,
  columnas: 30,
  filas: 500,
  celda: 2_000,
  titulo: 200
} as const;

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
  grafica: "Gráfica"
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
export function bloqueVacio(tipo: TipoBloque, id: string = nuevoId()): Bloque {
  switch (tipo) {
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
  gráfica: "grafica"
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
  }
  return null;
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
    case "tabla":
    case "grafica":
      return [b.titulo, b.columnas.join(" | "), ...b.filas.map((f) => f.join(" | "))].filter(Boolean).join("\n");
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
    if (b.tipo === "tabla" || b.tipo === "grafica") continue;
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
export function boardAHojas(titulo: string, bloques: Bloque[]): { nombre: string; filas: (string | number | null)[][]; negritas: number[] }[] {
  const general: (string | number | null)[][] = [[titulo]];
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
    if (b.tipo === "titulo" || b.tipo === "subtitulo") negritas.push(general.length);
    const t = textoPlanoDeBloque(b);
    if (t.trim()) for (const l of t.split("\n")) general.push([l]);
  }
  const hojas = [{ nombre: "Board", filas: general, negritas }];
  for (const t of tablasDelBoard(bloques)) {
    hojas.push({ nombre: t.nombre, filas: [t.columnas, ...t.filas.map((f) => f.map(celdaExcel))], negritas: [0] });
  }
  return hojas;
}
