/**
 * HOJA DE CÁLCULO (D-217): el motor de fórmulas de un bloque «Hoja» de un board.
 *
 * Puro y sin dependencias: lo usan la hoja en pantalla, el saneado, el PDF y
 * la exportación a Excel. Las fórmulas se escriben como en Excel en español
 * (`=SUMA(B2:B9)`, `=SI(C2>100;"alto";"bajo")`), y también se aceptan los
 * nombres en inglés y la coma como separador. Al exportar se traducen a lo
 * que Excel guarda por dentro (nombres en inglés, coma), y Excel recalcula
 * al abrir.
 */

// ── Modelo ───────────────────────────────────────────────────────────────────

export type Formato = "numero" | "moneda" | "porcentaje" | "texto";
export type Alineacion = "izq" | "centro" | "der";

export interface EstiloCelda {
  /** Negritas. */
  b?: true;
  /** Formato fijo; sin él, el que se deduce de lo escrito («$…», «…%»). */
  f?: Formato;
  a?: Alineacion;
  /** Ajustar texto: el texto largo baja de renglón y la fila crece (D-221). */
  w?: true;
}

/** Una gráfica que lee un rango de la hoja y se redibuja cuando cambia (D-218). */
export interface GraficaHoja {
  id: string;
  titulo: string;
  forma: "barras" | "lineas" | "area" | "pastel";
  /** «A1:C6». La primera columna son las etiquetas; la primera fila, si es texto, los nombres de las series. */
  rango: string;
}

export const MAX_GRAFICAS_HOJA = 6;
const FORMAS_GRAFICA: readonly GraficaHoja["forma"][] = ["barras", "lineas", "area", "pastel"];

export interface DatosHoja {
  columnas: number;
  filas: number;
  /** Lo que la persona escribió, por clave «B3». Sin claves vacías. */
  celdas: Record<string, string>;
  estilos: Record<string, EstiloCelda>;
  /** Ancho de cada columna en px (los que falten, el inicial). */
  anchos: number[];
  /** Alto de las filas que la persona cambió, por índice («3»: 60). Las demás, el normal. */
  altos?: Record<string, number>;
  graficas?: GraficaHoja[];
}

export const HOJA = {
  maxColumnas: 40,
  maxFilas: 1000,
  maxCeldas: 20_000,
  celda: 2_000,
  anchoMin: 48,
  anchoMax: 480,
  anchoInicial: 112,
  altoMin: 22,
  altoMax: 320,
  altoInicial: 30,
  columnasIniciales: 6,
  filasIniciales: 12
} as const;

export const FORMATOS: readonly Formato[] = ["numero", "moneda", "porcentaje", "texto"];

export interface ErrorHoja {
  error: "#¡REF!" | "#¡DIV/0!" | "#¡VALOR!" | "#¿NOMBRE?" | "#¡NUM!" | "#¡CIRC!" | "#¡ERROR!" | "#N/A";
}
/** El valor de una celda. `null` = vacía. */
export type Valor = number | string | boolean | ErrorHoja | null;

export function esError(v: unknown): v is ErrorHoja {
  return typeof v === "object" && v !== null && "error" in v;
}
const err = (e: ErrorHoja["error"]): ErrorHoja => ({ error: e });

// ── Claves ───────────────────────────────────────────────────────────────────

/** 0 → «A», 25 → «Z», 26 → «AA». */
export function letra(c: number): string {
  let s = "";
  let n = c + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function numeroDeLetras(l: string): number {
  let n = 0;
  for (const ch of l.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function clave(c: number, r: number): string {
  return `${letra(c)}${r + 1}`;
}

/** «B3» → { c: 1, r: 2 }. */
export function leerClave(k: string): { c: number; r: number } | null {
  const m = /^([A-Za-z]{1,3})(\d{1,7})$/.exec(k);
  if (!m) return null;
  const r = Number(m[2]) - 1;
  if (r < 0) return null;
  return { c: numeroDeLetras(m[1]!), r };
}

// ── Literales ────────────────────────────────────────────────────────────────

/** Un número escrito a mano: «1,234.50», «$1 200», «1.234,5». Sin «%». */
export function leerNumero(texto: string): number | null {
  let s = texto.trim().replace(/[\s$€£]/g, "");
  if (!s || !/^[-+]?[\d.,]+([eE][-+]?\d+)?$/.test(s)) return null;
  const comas = (s.match(/,/g) ?? []).length;
  const puntos = (s.match(/\./g) ?? []).length;
  if (comas && puntos) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (comas === 1 && !/,\d{3}$/.test(s)) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function esFormula(crudo: string): boolean {
  return crudo.length > 1 && crudo.startsWith("=");
}

/** Lo que vale algo escrito que no es fórmula. */
export function valorLiteral(crudo: string): Valor {
  if (!crudo.trim()) return null;
  if (crudo.startsWith("'")) return crudo.slice(1);
  const t = crudo.trim();
  const may = t.toUpperCase();
  if (may === "VERDADERO" || may === "TRUE") return true;
  if (may === "FALSO" || may === "FALSE") return false;
  // «007» es un código, no el número 7.
  if (/^[-+]?0\d/.test(t.replace(/[$\s]/g, ""))) return crudo;
  if (t.endsWith("%")) {
    const n = leerNumero(t.slice(0, -1));
    return n === null ? crudo : n / 100;
  }
  const n = leerNumero(t);
  return n === null ? crudo : n;
}

/** El formato que se deduce de lo escrito: «$1,200» es dinero, «15%» porcentaje. */
export function formatoDeducido(crudo: string): Formato | null {
  if (esFormula(crudo)) return null;
  const t = crudo.trim();
  if (/^[-+]?\$/.test(t) && leerNumero(t) !== null) return "moneda";
  if (t.endsWith("%") && leerNumero(t.slice(0, -1)) !== null) return "porcentaje";
  return null;
}

// ── Fórmulas: tokens ─────────────────────────────────────────────────────────

type Tok =
  | { t: "num"; v: number; i: number; j: number }
  | { t: "str"; v: string; i: number; j: number }
  | { t: "ref"; a: Ref; b?: Ref; i: number; j: number }
  | { t: "id"; v: string; i: number; j: number }
  | { t: "op"; v: string; i: number; j: number }
  | { t: "("; i: number; j: number }
  | { t: ")"; i: number; j: number }
  | { t: "sep"; v: string; i: number; j: number }
  | { t: "err"; v: string; i: number; j: number };

interface Ref {
  c: number;
  r: number;
  absC: boolean;
  absR: boolean;
}

const RE_REF = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})/;
const RE_ID = /^[A-Za-zÁÉÍÓÚÑáéíóúñ_][A-Za-z0-9ÁÉÍÓÚÑáéíóúñ_.]*/;
const RE_NUM = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/;
const RE_ERR = /^#(¡REF!|REF!|¡DIV\/0!|DIV\/0!|¡VALOR!|VALUE!|¿NOMBRE\?|NAME\?|¡NUM!|NUM!|N\/A|¡CIRC!|¡ERROR!)/;

function leerRef(s: string): { ref: Ref; largo: number } | null {
  const m = RE_REF.exec(s);
  if (!m) return null;
  // «LOG10(» o «A1B» no son referencias.
  const sigue = s[m[0].length];
  if (sigue !== undefined && /[A-Za-z0-9_.(]/.test(sigue)) return null;
  const r = Number(m[4]) - 1;
  if (r < 0) return null;
  return { ref: { c: numeroDeLetras(m[2]!), r, absC: m[1] === "$", absR: m[3] === "$" }, largo: m[0].length };
}

function tokenizar(f: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < f.length) {
    const ch = f[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const resto = f.slice(i);
    if (ch === '"') {
      let j = i + 1;
      let v = "";
      for (;;) {
        if (j >= f.length) return null;
        if (f[j] === '"') {
          if (f[j + 1] === '"') {
            v += '"';
            j += 2;
            continue;
          }
          break;
        }
        v += f[j];
        j++;
      }
      out.push({ t: "str", v, i, j: j + 1 });
      i = j + 1;
      continue;
    }
    const e = RE_ERR.exec(resto);
    if (e) {
      out.push({ t: "err", v: e[0], i, j: i + e[0].length });
      i += e[0].length;
      continue;
    }
    const a = leerRef(resto);
    if (a) {
      // ¿Un rango «A1:B3»?
      if (resto[a.largo] === ":") {
        const b = leerRef(resto.slice(a.largo + 1));
        if (b) {
          const largo = a.largo + 1 + b.largo;
          out.push({ t: "ref", a: a.ref, b: b.ref, i, j: i + largo });
          i += largo;
          continue;
        }
      }
      out.push({ t: "ref", a: a.ref, i, j: i + a.largo });
      i += a.largo;
      continue;
    }
    const n = RE_NUM.exec(resto);
    if (n) {
      out.push({ t: "num", v: Number(n[0]), i, j: i + n[0].length });
      i += n[0].length;
      continue;
    }
    const id = RE_ID.exec(resto);
    if (id) {
      out.push({ t: "id", v: id[0], i, j: i + id[0].length });
      i += id[0].length;
      continue;
    }
    const dos = resto.slice(0, 2);
    if (dos === "<=" || dos === ">=" || dos === "<>") {
      out.push({ t: "op", v: dos, i, j: i + 2 });
      i += 2;
      continue;
    }
    if ("+-*/^&=<>%".includes(ch)) out.push({ t: "op", v: ch, i, j: i + 1 });
    else if (ch === "(") out.push({ t: "(", i, j: i + 1 });
    else if (ch === ")") out.push({ t: ")", i, j: i + 1 });
    else if (ch === "," || ch === ";") out.push({ t: "sep", v: ch, i, j: i + 1 });
    else return null;
    i++;
  }
  return out;
}

// ── Fórmulas: árbol ──────────────────────────────────────────────────────────

type Nodo =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "bool"; v: boolean }
  | { k: "err"; v: ErrorHoja }
  | { k: "ref"; c: number; r: number }
  | { k: "rango"; c1: number; r1: number; c2: number; r2: number }
  | { k: "fn"; nombre: string; args: Nodo[] }
  | { k: "un"; op: string; a: Nodo }
  | { k: "pct"; a: Nodo }
  | { k: "bin"; op: string; a: Nodo; b: Nodo };

class ErrorDeSintaxis extends Error {}

function quitarAcentos(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Nombre en español (sin acentos) → nombre que Excel guarda. */
const EN_EXCEL: Record<string, string> = {
  SUMA: "SUM",
  PROMEDIO: "AVERAGE",
  MIN: "MIN",
  MAX: "MAX",
  CONTAR: "COUNT",
  CONTARA: "COUNTA",
  SI: "IF",
  Y: "AND",
  O: "OR",
  NO: "NOT",
  "SI.ERROR": "IFERROR",
  REDONDEAR: "ROUND",
  "REDONDEAR.MAS": "ROUNDUP",
  "REDONDEAR.MENOS": "ROUNDDOWN",
  ABS: "ABS",
  RAIZ: "SQRT",
  ENTERO: "INT",
  POTENCIA: "POWER",
  PRODUCTO: "PRODUCT",
  MEDIANA: "MEDIAN",
  "SUMAR.SI": "SUMIF",
  "CONTAR.SI": "COUNTIF",
  "PROMEDIO.SI": "AVERAGEIF",
  CONCATENAR: "CONCATENATE",
  LARGO: "LEN",
  MAYUSC: "UPPER",
  MINUSC: "LOWER",
  RESIDUO: "MOD"
};
const DE_INGLES: Record<string, string> = Object.fromEntries(Object.entries(EN_EXCEL).map(([es, en]) => [en, es]));
DE_INGLES.CONCAT = "CONCATENAR";

/** Las funciones que se conocen, con su nombre en español, para la ayuda. */
export const FUNCIONES: readonly string[] = Object.keys(EN_EXCEL);

function nombreCanonico(n: string): string | null {
  const k = quitarAcentos(n).toUpperCase();
  if (k in EN_EXCEL) return k;
  return DE_INGLES[k] ?? null;
}

function parsear(toks: Tok[]): Nodo {
  let p = 0;
  const ver = () => toks[p];
  const esOp = (...ops: string[]) => {
    const t = toks[p];
    return t?.t === "op" && ops.includes(t.v) ? t.v : null;
  };

  function comparacion(): Nodo {
    let a = concatenacion();
    for (let op = esOp("=", "<>", "<", ">", "<=", ">="); op; op = esOp("=", "<>", "<", ">", "<=", ">=")) {
      p++;
      a = { k: "bin", op, a, b: concatenacion() };
    }
    return a;
  }
  function concatenacion(): Nodo {
    let a = suma();
    while (esOp("&")) {
      p++;
      a = { k: "bin", op: "&", a, b: suma() };
    }
    return a;
  }
  function suma(): Nodo {
    let a = producto();
    for (let op = esOp("+", "-"); op; op = esOp("+", "-")) {
      p++;
      a = { k: "bin", op, a, b: producto() };
    }
    return a;
  }
  function producto(): Nodo {
    let a = potencia();
    for (let op = esOp("*", "/"); op; op = esOp("*", "/")) {
      p++;
      a = { k: "bin", op, a, b: potencia() };
    }
    return a;
  }
  function potencia(): Nodo {
    let a = unario();
    while (esOp("^")) {
      p++;
      a = { k: "bin", op: "^", a, b: unario() };
    }
    return a;
  }
  // Como en Excel, el signo pega más que «^»: -2^2 = 4.
  function unario(): Nodo {
    const op = esOp("-", "+");
    if (op) {
      p++;
      return { k: "un", op, a: unario() };
    }
    let a = primario();
    while (esOp("%")) {
      p++;
      a = { k: "pct", a };
    }
    return a;
  }
  function primario(): Nodo {
    const t = ver();
    if (!t) throw new ErrorDeSintaxis();
    p++;
    switch (t.t) {
      case "num":
        return { k: "num", v: t.v };
      case "str":
        return { k: "str", v: t.v };
      case "err":
        return { k: "err", v: err(errorCanonico(t.v)) };
      case "ref":
        return t.b
          ? { k: "rango", c1: Math.min(t.a.c, t.b.c), r1: Math.min(t.a.r, t.b.r), c2: Math.max(t.a.c, t.b.c), r2: Math.max(t.a.r, t.b.r) }
          : { k: "ref", c: t.a.c, r: t.a.r };
      case "(": {
        const a = comparacion();
        if (ver()?.t !== ")") throw new ErrorDeSintaxis();
        p++;
        return a;
      }
      case "id": {
        const may = quitarAcentos(t.v).toUpperCase();
        if (ver()?.t !== "(") {
          if (may === "VERDADERO" || may === "TRUE") return { k: "bool", v: true };
          if (may === "FALSO" || may === "FALSE") return { k: "bool", v: false };
          return { k: "err", v: err("#¿NOMBRE?") };
        }
        p++;
        const args: Nodo[] = [];
        if (ver()?.t === ")") p++;
        else {
          for (;;) {
            args.push(comparacion());
            const s = ver();
            if (s?.t === "sep") {
              p++;
              continue;
            }
            if (s?.t === ")") {
              p++;
              break;
            }
            throw new ErrorDeSintaxis();
          }
        }
        // Sin paréntesis vacíos (VERDADERO()/FALSO() valen).
        if (!args.length && (may === "VERDADERO" || may === "TRUE")) return { k: "bool", v: true };
        if (!args.length && (may === "FALSO" || may === "FALSE")) return { k: "bool", v: false };
        const nombre = nombreCanonico(t.v);
        return nombre ? { k: "fn", nombre, args } : { k: "err", v: err("#¿NOMBRE?") };
      }
      default:
        throw new ErrorDeSintaxis();
    }
  }

  const raiz = comparacion();
  if (p !== toks.length) throw new ErrorDeSintaxis();
  return raiz;
}

function errorCanonico(s: string): ErrorHoja["error"] {
  const k = s.replace(/[¡¿]/g, "").toUpperCase();
  if (k.startsWith("#REF")) return "#¡REF!";
  if (k.startsWith("#DIV")) return "#¡DIV/0!";
  if (k.startsWith("#VAL")) return "#¡VALOR!";
  if (k.startsWith("#NOMBRE") || k.startsWith("#NAME")) return "#¿NOMBRE?";
  if (k.startsWith("#NUM")) return "#¡NUM!";
  if (k.startsWith("#N/A")) return "#N/A";
  if (k.startsWith("#CIRC")) return "#¡CIRC!";
  return "#¡ERROR!";
}

const cacheArbol = new Map<string, Nodo | ErrorHoja>();
function arbol(formula: string): Nodo | ErrorHoja {
  const previo = cacheArbol.get(formula);
  if (previo) return previo;
  let res: Nodo | ErrorHoja;
  const toks = tokenizar(formula.slice(1));
  if (!toks || !toks.length) res = err("#¡ERROR!");
  else {
    try {
      res = parsear(toks);
    } catch {
      res = err("#¡ERROR!");
    }
  }
  if (cacheArbol.size > 5000) cacheArbol.clear();
  cacheArbol.set(formula, res);
  return res;
}

// ── Evaluar ──────────────────────────────────────────────────────────────────

/** Un rango ya leído: valores por filas. */
interface Matriz {
  m: Valor[][];
}
type Resultado = Valor | Matriz;
const esMatriz = (v: Resultado): v is Matriz => typeof v === "object" && v !== null && "m" in v;

function aNumero(v: Valor): number | ErrorHoja {
  if (esError(v)) return v;
  if (v === null) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (!v.trim()) return 0;
  const n = valorLiteral(v);
  return typeof n === "number" ? n : err("#¡VALOR!");
}

function aTexto(v: Valor): string | ErrorHoja {
  if (esError(v)) return v;
  if (v === null) return "";
  if (typeof v === "boolean") return v ? "VERDADERO" : "FALSO";
  if (typeof v === "number") return textoGeneral(v);
  return v;
}

function aBooleano(v: Valor): boolean | ErrorHoja {
  if (esError(v)) return v;
  if (v === null) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  const may = v.trim().toUpperCase();
  if (may === "VERDADERO" || may === "TRUE") return true;
  if (may === "FALSO" || may === "FALSE") return false;
  return err("#¡VALOR!");
}

/** Comparación al estilo Excel: números < textos < lógicos; textos sin mayúsculas. */
function comparar(a: Valor, b: Valor): number {
  const rango = (v: Valor) => (typeof v === "boolean" ? 2 : typeof v === "string" ? 1 : 0);
  const x = a === null ? (typeof b === "string" ? "" : typeof b === "boolean" ? false : 0) : a;
  const y = b === null ? (typeof a === "string" ? "" : typeof a === "boolean" ? false : 0) : b;
  if (rango(x) !== rango(y)) return rango(x) - rango(y);
  if (typeof x === "number" && typeof y === "number") return x === y ? 0 : x < y ? -1 : 1;
  if (typeof x === "boolean" && typeof y === "boolean") return Number(x) - Number(y);
  const s = String(x).toLowerCase();
  const t = String(y).toLowerCase();
  return s === t ? 0 : s < t ? -1 : 1;
}

/** «>5», «<>x», «=hola», «7» o un número: ¿cumple v? */
function criterio(c: Valor): (v: Valor) => boolean {
  if (typeof c === "number" || typeof c === "boolean") return (v) => v !== null && comparar(v, c) === 0;
  const s = c === null || esError(c) ? "" : c;
  const m = /^(<=|>=|<>|=|<|>)?(.*)$/s.exec(s)!;
  const op = m[1] ?? "=";
  const objetivoCrudo = m[2]!;
  const objetivo = valorLiteral(objetivoCrudo);
  const vacio = objetivoCrudo === "";
  return (v) => {
    if (vacio) return op === "<>" ? v !== null && v !== "" : v === null || v === "";
    if (v === null) return op === "<>";
    // Un texto solo se compara con números si se lee como número.
    const x = typeof objetivo === "number" && typeof v === "string" ? (valorLiteral(v) as Valor) : v;
    if (typeof objetivo === "number" && typeof x !== "number") return op === "<>";
    const k = comparar(x, objetivo);
    switch (op) {
      case "<":
        return k < 0;
      case ">":
        return k > 0;
      case "<=":
        return k <= 0;
      case ">=":
        return k >= 0;
      case "<>":
        return k !== 0;
      default:
        return k === 0;
    }
  };
}

function redondear(n: number, d: number, modo: "cerca" | "arriba" | "abajo"): number {
  const f = 10 ** Math.trunc(d);
  const x = Math.abs(n) * f;
  // El épsilon evita que 1.005 se quede en 1.00 por la representación binaria.
  const r = modo === "cerca" ? Math.round(x + 1e-9) : modo === "arriba" ? Math.ceil(x - 1e-9) : Math.floor(x + 1e-9);
  return (Math.sign(n) * r) / f;
}

function finito(n: number): number | ErrorHoja {
  return Number.isFinite(n) ? n : err("#¡NUM!");
}

export interface Calculo {
  /** El valor de una celda (calculado una vez y recordado). */
  valor(c: number, r: number): Valor;
}

/** Calcula una hoja. Perezoso: solo evalúa lo que se pide y lo que eso necesita. */
export function calcular(h: Pick<DatosHoja, "celdas" | "columnas" | "filas">): Calculo {
  const hechos = new Map<string, Valor>();
  const enCurso = new Set<string>();

  function valor(c: number, r: number): Valor {
    if (c < 0 || r < 0 || c >= h.columnas || r >= h.filas) return null;
    const k = clave(c, r);
    if (hechos.has(k)) return hechos.get(k)!;
    const crudo = h.celdas[k];
    if (crudo === undefined) return null;
    if (!esFormula(crudo)) {
      const v = valorLiteral(crudo);
      hechos.set(k, v);
      return v;
    }
    if (enCurso.has(k)) return err("#¡CIRC!");
    enCurso.add(k);
    const a = arbol(crudo);
    let v: Valor;
    if (esError(a)) v = a;
    else {
      const res = evaluar(a);
      v = esMatriz(res) ? (res.m[0]?.[0] ?? null) : res;
      // Una fórmula que apunta a una celda vacía vale 0, como en Excel.
      if (v === null) v = 0;
    }
    enCurso.delete(k);
    hechos.set(k, v);
    return v;
  }

  function escalar(n: Nodo): Valor {
    const v = evaluar(n);
    if (!esMatriz(v)) return v;
    // Un rango de una sola celda vale como esa celda.
    return v.m.length === 1 && v.m[0]!.length === 1 ? v.m[0]![0]! : err("#¡VALOR!");
  }

  /** Los valores de los argumentos, aplanados (rangos incluidos). */
  function aplanar(args: Nodo[]): { v: Valor; deRango: boolean }[] {
    const out: { v: Valor; deRango: boolean }[] = [];
    for (const a of args) {
      const v = evaluar(a);
      if (esMatriz(v)) for (const fila of v.m) for (const x of fila) out.push({ v: x, deRango: true });
      else out.push({ v, deRango: false });
    }
    return out;
  }

  /** Los números para SUMA, PROMEDIO…: de un rango, solo los números; sueltos, lo que se lea como número. */
  function numeros(args: Nodo[]): number[] | ErrorHoja {
    const out: number[] = [];
    for (const { v, deRango } of aplanar(args)) {
      if (esError(v)) return v;
      if (deRango) {
        if (typeof v === "number") out.push(v);
        continue;
      }
      if (v === null) continue;
      const n = aNumero(v);
      if (esError(n)) return n;
      out.push(n);
    }
    return out;
  }

  function rango(n: Nodo): Valor[][] | ErrorHoja {
    const v = evaluar(n);
    if (esMatriz(v)) return v.m;
    if (esError(v)) return v;
    return [[v]];
  }

  function funcion(nombre: string, args: Nodo[]): Resultado {
    const nArgs = (min: number, max = min) => args.length >= min && args.length <= max;
    switch (nombre) {
      case "SUMA": {
        const ns = numeros(args);
        return esError(ns) ? ns : finito(ns.reduce((s, x) => s + x, 0));
      }
      case "PRODUCTO": {
        const ns = numeros(args);
        return esError(ns) ? ns : finito(ns.length ? ns.reduce((s, x) => s * x, 1) : 0);
      }
      case "PROMEDIO": {
        const ns = numeros(args);
        if (esError(ns)) return ns;
        return ns.length ? ns.reduce((s, x) => s + x, 0) / ns.length : err("#¡DIV/0!");
      }
      case "MIN":
      case "MAX": {
        const ns = numeros(args);
        if (esError(ns)) return ns;
        return ns.length ? (nombre === "MIN" ? Math.min(...ns) : Math.max(...ns)) : 0;
      }
      case "MEDIANA": {
        const ns = numeros(args);
        if (esError(ns)) return ns;
        if (!ns.length) return err("#¡NUM!");
        const o = [...ns].sort((a, b) => a - b);
        const m = Math.floor(o.length / 2);
        return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
      }
      case "CONTAR":
        return aplanar(args).filter(({ v, deRango }) => typeof v === "number" || (!deRango && v !== null && !esError(v) && typeof aNumero(v) === "number")).length;
      case "CONTARA":
        return aplanar(args).filter(({ v }) => v !== null && v !== "").length;
      case "SI": {
        if (!nArgs(2, 3)) return err("#¡VALOR!");
        const c = aBooleano(escalar(args[0]!));
        if (esError(c)) return c;
        if (c) return evaluar(args[1]!);
        return args[2] ? evaluar(args[2]) : false;
      }
      case "SI.ERROR": {
        if (!nArgs(2)) return err("#¡VALOR!");
        const v = escalar(args[0]!);
        return esError(v) ? evaluar(args[1]!) : v;
      }
      case "Y":
      case "O": {
        if (!args.length) return err("#¡VALOR!");
        const bs: boolean[] = [];
        for (const { v, deRango } of aplanar(args)) {
          if (esError(v)) return v;
          if (deRango && typeof v !== "boolean" && typeof v !== "number") continue;
          const b = aBooleano(v);
          if (esError(b)) return b;
          bs.push(b);
        }
        if (!bs.length) return err("#¡VALOR!");
        return nombre === "Y" ? bs.every(Boolean) : bs.some(Boolean);
      }
      case "NO": {
        if (!nArgs(1)) return err("#¡VALOR!");
        const b = aBooleano(escalar(args[0]!));
        return esError(b) ? b : !b;
      }
      case "REDONDEAR":
      case "REDONDEAR.MAS":
      case "REDONDEAR.MENOS": {
        if (!nArgs(1, 2)) return err("#¡VALOR!");
        const n = aNumero(escalar(args[0]!));
        const d = args[1] ? aNumero(escalar(args[1])) : 0;
        if (esError(n)) return n;
        if (esError(d)) return d;
        return redondear(n, d, nombre === "REDONDEAR" ? "cerca" : nombre === "REDONDEAR.MAS" ? "arriba" : "abajo");
      }
      case "ABS":
      case "RAIZ":
      case "ENTERO": {
        if (!nArgs(1)) return err("#¡VALOR!");
        const n = aNumero(escalar(args[0]!));
        if (esError(n)) return n;
        if (nombre === "ABS") return Math.abs(n);
        if (nombre === "ENTERO") return Math.floor(n);
        return n < 0 ? err("#¡NUM!") : Math.sqrt(n);
      }
      case "POTENCIA":
      case "RESIDUO": {
        if (!nArgs(2)) return err("#¡VALOR!");
        const a = aNumero(escalar(args[0]!));
        const b = aNumero(escalar(args[1]!));
        if (esError(a)) return a;
        if (esError(b)) return b;
        if (nombre === "POTENCIA") return finito(a ** b);
        if (b === 0) return err("#¡DIV/0!");
        return a - b * Math.floor(a / b);
      }
      case "SUMAR.SI":
      case "PROMEDIO.SI":
      case "CONTAR.SI": {
        const conSuma = nombre !== "CONTAR.SI";
        if (!nArgs(2, conSuma ? 3 : 2)) return err("#¡VALOR!");
        const donde = rango(args[0]!);
        if (esError(donde)) return donde;
        const crit = escalar(args[1]!);
        if (esError(crit)) return crit;
        const cumple = criterio(crit);
        const sumar = args[2] ? rango(args[2]) : donde;
        if (esError(sumar)) return sumar;
        let total = 0;
        let cuenta = 0;
        donde.forEach((fila, i) =>
          fila.forEach((v, j) => {
            if (!cumple(v)) return;
            cuenta++;
            const s = sumar[i]?.[j];
            if (typeof s === "number") total += s;
          })
        );
        if (nombre === "CONTAR.SI") return cuenta;
        if (nombre === "SUMAR.SI") return total;
        return cuenta ? total / cuenta : err("#¡DIV/0!");
      }
      case "CONCATENAR": {
        let s = "";
        for (const { v } of aplanar(args)) {
          const t = aTexto(v);
          if (esError(t)) return t;
          s += t;
        }
        return s;
      }
      case "LARGO":
      case "MAYUSC":
      case "MINUSC": {
        if (!nArgs(1)) return err("#¡VALOR!");
        const t = aTexto(escalar(args[0]!));
        if (esError(t)) return t;
        return nombre === "LARGO" ? t.length : nombre === "MAYUSC" ? t.toUpperCase() : t.toLowerCase();
      }
    }
    return err("#¿NOMBRE?");
  }

  function evaluar(n: Nodo): Resultado {
    switch (n.k) {
      case "num":
      case "str":
      case "bool":
        return n.v;
      case "err":
        return n.v;
      case "ref":
        if (n.c >= HOJA.maxColumnas || n.r >= HOJA.maxFilas) return err("#¡REF!");
        return valor(n.c, n.r);
      case "rango": {
        if (n.c2 >= HOJA.maxColumnas || n.r2 >= HOJA.maxFilas) return err("#¡REF!");
        const m: Valor[][] = [];
        // Lo que queda fuera de la hoja está vacío: no hace falta recorrerlo.
        const r2 = Math.min(n.r2, h.filas - 1);
        const c2 = Math.min(n.c2, h.columnas - 1);
        for (let r = n.r1; r <= r2; r++) {
          const fila: Valor[] = [];
          for (let c = n.c1; c <= c2; c++) fila.push(valor(c, r));
          m.push(fila);
        }
        return m.length && m[0]!.length ? { m } : { m: [[null]] };
      }
      case "fn":
        return funcion(n.nombre, n.args);
      case "un": {
        const v = aNumero(escalar(n.a));
        if (esError(v)) return v;
        return n.op === "-" ? -v : v;
      }
      case "pct": {
        const v = aNumero(escalar(n.a));
        return esError(v) ? v : v / 100;
      }
      case "bin": {
        const a = escalar(n.a);
        const b = escalar(n.b);
        if (esError(a)) return a;
        if (esError(b)) return b;
        if (n.op === "&") {
          const s = aTexto(a);
          const t = aTexto(b);
          if (esError(s)) return s;
          if (esError(t)) return t;
          return s + t;
        }
        if (["=", "<>", "<", ">", "<=", ">="].includes(n.op)) {
          const k = comparar(a, b);
          return n.op === "=" ? k === 0 : n.op === "<>" ? k !== 0 : n.op === "<" ? k < 0 : n.op === ">" ? k > 0 : n.op === "<=" ? k <= 0 : k >= 0;
        }
        const x = aNumero(a);
        const y = aNumero(b);
        if (esError(x)) return x;
        if (esError(y)) return y;
        switch (n.op) {
          case "+":
            return x + y;
          case "-":
            return x - y;
          case "*":
            return x * y;
          case "/":
            return y === 0 ? err("#¡DIV/0!") : x / y;
          case "^":
            return finito(x ** y);
        }
        return err("#¡ERROR!");
      }
    }
  }

  return { valor };
}

// ── Mostrar ──────────────────────────────────────────────────────────────────

const GENERAL = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 10, useGrouping: false });
const NUMERO = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONEDA = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", currencyDisplay: "narrowSymbol" });
const PORCENTAJE = new Intl.NumberFormat("es-MX", { style: "percent", maximumFractionDigits: 2 });

/** Un número «General», como Excel: sin miles y sin el ruido de 0.1 + 0.2. */
function textoGeneral(n: number): string {
  if (n !== 0 && (Math.abs(n) >= 1e15 || Math.abs(n) < 1e-9)) return n.toExponential(4).replace("e+", "E+").replace("e-", "E-");
  return GENERAL.format(Number(n.toPrecision(15)));
}

/** El formato con el que se muestra una celda. */
export function formatoDe(crudo: string | undefined, estilo: EstiloCelda | undefined): Formato | null {
  return estilo?.f ?? (crudo ? formatoDeducido(crudo) : null);
}

export function mostrar(v: Valor, formato: Formato | null): string {
  if (v === null) return "";
  if (esError(v)) return v.error;
  if (typeof v === "boolean") return v ? "VERDADERO" : "FALSO";
  if (typeof v === "string") return v;
  switch (formato) {
    case "numero":
      return NUMERO.format(v);
    case "moneda":
      return MONEDA.format(v);
    case "porcentaje":
      return PORCENTAJE.format(v);
    default:
      return textoGeneral(v);
  }
}

/** Dónde se alinea un valor si la persona no eligió: números a la derecha, como en Excel. */
export function alineacionDe(v: Valor, estilo: EstiloCelda | undefined): Alineacion {
  if (estilo?.a) return estilo.a;
  if (typeof v === "number" && estilo?.f !== "texto") return "der";
  if (typeof v === "boolean" || esError(v)) return "centro";
  return "izq";
}

// ── Reescribir referencias ───────────────────────────────────────────────────

/** Recorre las referencias de una fórmula y las reescribe; el resto queda tal cual. */
function reescribir(formula: string, f: (t: Extract<Tok, { t: "ref" }>) => string | null): string {
  if (!esFormula(formula)) return formula;
  const cuerpo = formula.slice(1);
  const toks = tokenizar(cuerpo);
  if (!toks) return formula;
  let out = "";
  let i = 0;
  for (const t of toks) {
    if (t.t !== "ref") continue;
    const nuevo = f(t);
    if (nuevo === null) continue;
    out += cuerpo.slice(i, t.i) + nuevo;
    i = t.j;
  }
  return `=${out}${cuerpo.slice(i)}`;
}

function textoRef(r: Ref): string {
  return `${r.absC ? "$" : ""}${letra(r.c)}${r.absR ? "$" : ""}${r.r + 1}`;
}

/**
 * La fórmula copiada a otro sitio: las referencias relativas se mueven lo
 * mismo que la celda; las de «$» se quedan. Lo que se salga, #¡REF!.
 */
export function desplazarFormula(formula: string, dc: number, dr: number): string {
  return reescribir(formula, (t) => {
    const mover = (r: Ref): Ref | null => {
      const c = r.absC ? r.c : r.c + dc;
      const f = r.absR ? r.r : r.r + dr;
      return c < 0 || f < 0 || c >= HOJA.maxColumnas || f >= HOJA.maxFilas ? null : { ...r, c, r: f };
    };
    const a = mover(t.a);
    const b = t.b ? mover(t.b) : undefined;
    if (!a || b === null) return "#¡REF!";
    return b ? `${textoRef(a)}:${textoRef(b)}` : textoRef(a);
  });
}

export type Eje = "fila" | "columna";

/**
 * Las referencias después de insertar (`cantidad` > 0) o borrar (< 0) filas
 * o columnas a partir de `indice`. Como en Excel: lo que estaba después se
 * corre; una referencia a lo borrado es #¡REF!; un rango que lo cruza se
 * encoge, y uno que lo recibe dentro se agranda.
 */
export function ajustarFormula(formula: string, eje: Eje, indice: number, cantidad: number): string {
  const pos = (r: Ref) => (eje === "fila" ? r.r : r.c);
  const con = (r: Ref, v: number): Ref => (eje === "fila" ? { ...r, r: v } : { ...r, c: v });
  return reescribir(formula, (t) => {
    if (cantidad > 0) {
      const mover = (r: Ref) => (pos(r) >= indice ? con(r, pos(r) + cantidad) : r);
      const a = mover(t.a);
      return t.b ? `${textoRef(a)}:${textoRef(mover(t.b))}` : textoRef(a);
    }
    const n = -cantidad;
    const fin = indice + n - 1;
    if (!t.b) {
      const p = pos(t.a);
      if (p >= indice && p <= fin) return "#¡REF!";
      return textoRef(p > fin ? con(t.a, p - n) : t.a);
    }
    const [x, y] = pos(t.a) <= pos(t.b) ? [t.a, t.b] : [t.b, t.a];
    const p1 = pos(x);
    const p2 = pos(y);
    if (p1 >= indice && p2 <= fin) return "#¡REF!";
    const n1 = p1 < indice ? p1 : p1 > fin ? p1 - n : indice;
    const n2 = p2 < indice ? p2 : p2 > fin ? p2 - n : indice - 1;
    return `${textoRef(con(x, n1))}:${textoRef(con(y, n2))}`;
  });
}

/** Mueve celdas, estilos y anchos al insertar o borrar filas/columnas, y ajusta las fórmulas. */
export function insertarOBorrar(h: DatosHoja, eje: Eje, indice: number, cantidad: number): DatosHoja {
  const n = -cantidad;
  const mover = (k: string): string | null => {
    const p = leerClave(k);
    if (!p) return null;
    const v = eje === "fila" ? p.r : p.c;
    let nv = v;
    if (cantidad > 0) nv = v >= indice ? v + cantidad : v;
    else if (v >= indice && v < indice + n) return null;
    else nv = v >= indice + n ? v - n : v;
    const c = eje === "columna" ? nv : p.c;
    const r = eje === "fila" ? nv : p.r;
    if (c >= HOJA.maxColumnas || r >= HOJA.maxFilas) return null;
    return clave(c, r);
  };
  const celdas: Record<string, string> = {};
  for (const [k, v] of Object.entries(h.celdas)) {
    const nk = mover(k);
    if (nk) celdas[nk] = ajustarFormula(v, eje, indice, cantidad);
  }
  const estilos: Record<string, EstiloCelda> = {};
  for (const [k, v] of Object.entries(h.estilos)) {
    const nk = mover(k);
    if (nk) estilos[nk] = v;
  }
  let anchos = h.anchos;
  if (eje === "columna") {
    anchos = [...h.anchos];
    if (cantidad > 0) anchos.splice(indice, 0, ...Array<number>(cantidad).fill(HOJA.anchoInicial));
    else anchos.splice(indice, n);
  }
  let altos = h.altos;
  if (eje === "fila" && altos) {
    const nuevos: Record<string, number> = {};
    for (const [k, v] of Object.entries(altos)) {
      const i = Number(k);
      if (cantidad > 0) nuevos[String(i >= indice ? i + cantidad : i)] = v;
      else if (i < indice) nuevos[k] = v;
      else if (i >= indice + n) nuevos[String(i - n)] = v;
    }
    altos = nuevos;
  }
  // Las gráficas siguen a sus datos, como una fórmula; si se borraron enteros, se van.
  const graficas = h.graficas
    ?.map((g) => ({ ...g, rango: ajustarFormula(`=${g.rango}`, eje, indice, cantidad).slice(1) }))
    .filter((g) => leerRango(g.rango));
  const total = eje === "fila" ? h.filas : h.columnas;
  const max = eje === "fila" ? HOJA.maxFilas : HOJA.maxColumnas;
  const nuevoTotal = Math.max(1, Math.min(max, total + cantidad));
  return {
    ...h,
    celdas,
    estilos,
    anchos: anchos.slice(0, eje === "columna" ? nuevoTotal : undefined),
    filas: eje === "fila" ? nuevoTotal : h.filas,
    columnas: eje === "columna" ? nuevoTotal : h.columnas,
    ...(altos ? { altos } : {}),
    ...(graficas ? { graficas } : {})
  };
}

// ── Para Excel ───────────────────────────────────────────────────────────────

/**
 * La fórmula como la guarda un .xlsx: sin «=», nombres en inglés, coma como
 * separador, errores sin «¡¿». Excel la muestra luego en el idioma de quien abre.
 */
export function formulaParaExcel(formula: string): string {
  const cuerpo = formula.slice(1);
  const toks = tokenizar(cuerpo);
  if (!toks) return cuerpo;
  let out = "";
  let i = 0;
  toks.forEach((t, n) => {
    let nuevo: string | null = null;
    if (t.t === "sep") nuevo = ",";
    else if (t.t === "err") nuevo = errorCanonico(t.v).replace(/[¡¿]/g, "").replace("#VALOR!", "#VALUE!").replace("#NOMBRE?", "#NAME?").replace("#CIRC!", "#REF!").replace("#ERROR!", "#VALUE!");
    else if (t.t === "id") {
      const may = quitarAcentos(t.v).toUpperCase();
      if (toks[n + 1]?.t === "(") {
        const es = nombreCanonico(t.v);
        if (es) nuevo = EN_EXCEL[es]!;
      } else if (may === "VERDADERO") nuevo = "TRUE";
      else if (may === "FALSO") nuevo = "FALSE";
    }
    if (nuevo === null) return;
    out += cuerpo.slice(i, t.i) + nuevo;
    i = t.j;
  });
  return out + cuerpo.slice(i);
}

// ── Saneado ──────────────────────────────────────────────────────────────────

const RE_CLAVE = /^[A-Z]{1,2}\d{1,4}$/;

function entero(v: unknown, min: number, max: number, defecto: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : defecto;
}

function textoCelda(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v === "boolean") return v ? "VERDADERO" : "FALSO";
  if (typeof v !== "string") return null;
  const s = v.replace(/\r\n?/g, "\n").slice(0, HOJA.celda);
  return s.trim() ? s : null;
}

/** Celdas desde una rejilla de filas (lo que da la IA o un pegado). */
export function celdasDeRejilla(filas: unknown[][], origen = { c: 0, r: 0 }): Record<string, string> {
  const celdas: Record<string, string> = {};
  filas.slice(0, HOJA.maxFilas - origen.r).forEach((fila, r) => {
    if (!Array.isArray(fila)) return;
    fila.slice(0, HOJA.maxColumnas - origen.c).forEach((v, c) => {
      const t = textoCelda(v);
      if (t !== null) celdas[clave(origen.c + c, origen.r + r)] = t;
    });
  });
  return celdas;
}

/** Valida una hoja que viene de la base, del editor o de la IA. */
export function sanearHoja(o: Record<string, unknown>): DatosHoja {
  let celdas: Record<string, string> = {};
  let filasMin = 0;
  let columnasMin = 0;
  if (o.celdas && typeof o.celdas === "object" && !Array.isArray(o.celdas)) {
    let n = 0;
    for (const [k, v] of Object.entries(o.celdas as Record<string, unknown>)) {
      const kk = k.toUpperCase();
      if (!RE_CLAVE.test(kk) || n >= HOJA.maxCeldas) continue;
      const p = leerClave(kk)!;
      if (p.c >= HOJA.maxColumnas || p.r >= HOJA.maxFilas) continue;
      const t = textoCelda(v);
      if (t === null) continue;
      celdas[kk] = t;
      n++;
    }
  } else {
    // La IA: «filas» como rejilla, y quizá «columnas» como encabezados.
    const rejilla: unknown[][] = [];
    if (Array.isArray(o.columnas)) rejilla.push(o.columnas);
    if (Array.isArray(o.filas)) for (const f of o.filas) if (Array.isArray(f)) rejilla.push(f);
    celdas = celdasDeRejilla(rejilla);
  }
  for (const k of Object.keys(celdas)) {
    const p = leerClave(k)!;
    filasMin = Math.max(filasMin, p.r + 1);
    columnasMin = Math.max(columnasMin, p.c + 1);
  }
  const estilos: Record<string, EstiloCelda> = {};
  if (o.estilos && typeof o.estilos === "object" && !Array.isArray(o.estilos)) {
    for (const [k, v] of Object.entries(o.estilos as Record<string, unknown>)) {
      if (!RE_CLAVE.test(k) || !v || typeof v !== "object") continue;
      const e = v as Record<string, unknown>;
      const limpio: EstiloCelda = {};
      if (e.b === true) limpio.b = true;
      if (typeof e.f === "string" && (FORMATOS as readonly string[]).includes(e.f)) limpio.f = e.f as Formato;
      if (e.a === "izq" || e.a === "centro" || e.a === "der") limpio.a = e.a;
      if (e.w === true) limpio.w = true;
      if (Object.keys(limpio).length) estilos[k] = limpio;
    }
  }
  const columnas = Math.max(columnasMin, entero(typeof o.columnas === "number" ? o.columnas : NaN, 1, HOJA.maxColumnas, HOJA.columnasIniciales));
  const filas = Math.max(filasMin, entero(typeof o.filas === "number" ? o.filas : NaN, 1, HOJA.maxFilas, HOJA.filasIniciales));
  const anchos = Array.isArray(o.anchos)
    ? o.anchos.slice(0, columnas).map((a) => entero(a, HOJA.anchoMin, HOJA.anchoMax, HOJA.anchoInicial))
    : [];
  const altos: Record<string, number> = {};
  if (o.altos && typeof o.altos === "object" && !Array.isArray(o.altos)) {
    for (const [k, v] of Object.entries(o.altos as Record<string, unknown>)) {
      const i = Number(k);
      if (!/^\d{1,4}$/.test(k) || i >= filas || typeof v !== "number" || !Number.isFinite(v)) continue;
      altos[String(i)] = entero(v, HOJA.altoMin, HOJA.altoMax, HOJA.altoInicial);
    }
  }
  const graficas: GraficaHoja[] = [];
  if (Array.isArray(o.graficas)) {
    for (const x of o.graficas.slice(0, MAX_GRAFICAS_HOJA)) {
      if (!x || typeof x !== "object") continue;
      const g = x as Record<string, unknown>;
      const rango = typeof g.rango === "string" ? leerRango(g.rango.toUpperCase()) : null;
      if (!rango) continue;
      graficas.push({
        id: typeof g.id === "string" && /^[\w-]{1,64}$/.test(g.id) ? g.id : `g${graficas.length + 1}`,
        titulo: typeof g.titulo === "string" ? g.titulo.slice(0, 200) : "",
        forma: typeof g.forma === "string" && (FORMAS_GRAFICA as readonly string[]).includes(g.forma) ? (g.forma as GraficaHoja["forma"]) : "barras",
        rango: `${clave(rango.c1, rango.r1)}:${clave(rango.c2, rango.r2)}`
      });
    }
  }
  // Lo que la IA no rellenó: un par de filas y columnas libres alrededor.
  const vieneDeIa = !(o.celdas && typeof o.celdas === "object");
  return {
    columnas: vieneDeIa ? Math.min(HOJA.maxColumnas, Math.max(columnas, columnasMin + 1, HOJA.columnasIniciales)) : columnas,
    filas: vieneDeIa ? Math.min(HOJA.maxFilas, Math.max(filas, filasMin + 3)) : filas,
    celdas,
    estilos,
    anchos,
    ...(Object.keys(altos).length ? { altos } : {}),
    ...(graficas.length ? { graficas } : {})
  };
}

// ── Formato de un rango (D-221) ──────────────────────────────────────────────

/** Lo que se cambia de golpe en un rango: `true` lo pone, `false`/`null` lo quita. */
export interface CambioEstilo {
  b?: boolean;
  w?: boolean;
  a?: Alineacion | null;
}

/** Pone (o quita) negritas, ajustar texto o alineación en todas las celdas de un rango. */
export function darEstilo(h: DatosHoja, g: Rango, cambio: CambioEstilo): DatosHoja {
  const estilos = { ...h.estilos };
  const r2 = Math.min(g.r2, h.filas - 1);
  const c2 = Math.min(g.c2, h.columnas - 1);
  for (let r = g.r1; r <= r2; r++) {
    for (let c = g.c1; c <= c2; c++) {
      const k = clave(c, r);
      const e: EstiloCelda = { ...estilos[k] };
      if (cambio.b === true) e.b = true;
      else if (cambio.b === false) delete e.b;
      if (cambio.w === true) e.w = true;
      else if (cambio.w === false) delete e.w;
      if (cambio.a) e.a = cambio.a;
      else if (cambio.a === null) delete e.a;
      if (Object.keys(e).length) estilos[k] = e;
      else delete estilos[k];
    }
  }
  return { ...h, estilos };
}

/** ¿Todas las celdas del rango tienen esa marca? (para saber si el botón pone o quita). */
export function todasCon(h: DatosHoja, g: Rango, marca: "b" | "w"): boolean {
  for (let r = g.r1; r <= Math.min(g.r2, h.filas - 1); r++)
    for (let c = g.c1; c <= Math.min(g.c2, h.columnas - 1); c++) if (!h.estilos[clave(c, r)]?.[marca]) return false;
  return true;
}

/** Ancho de las columnas c1…c2 (acotado). */
export function cambiarAncho(h: DatosHoja, c1: number, c2: number, ancho: number): DatosHoja {
  const w = Math.round(Math.min(HOJA.anchoMax, Math.max(HOJA.anchoMin, ancho)));
  const anchos = Array.from({ length: Math.max(h.anchos.length, c2 + 1) }, (_, c) => h.anchos[c] ?? HOJA.anchoInicial);
  for (let c = c1; c <= c2; c++) anchos[c] = w;
  return { ...h, anchos };
}

/** Alto de las filas r1…r2; `null` las devuelve al normal. */
export function cambiarAlto(h: DatosHoja, r1: number, r2: number, alto: number | null): DatosHoja {
  const altos = { ...h.altos };
  for (let r = r1; r <= r2; r++) {
    if (alto === null) delete altos[String(r)];
    else altos[String(r)] = Math.round(Math.min(HOJA.altoMax, Math.max(HOJA.altoMin, alto)));
  }
  const resto: DatosHoja = { ...h };
  delete resto.altos;
  return Object.keys(altos).length ? { ...resto, altos } : resto;
}

/** «B2:D7» (o «B2») → rango; null si no se lee. */
export function leerRango(texto: string): Rango | null {
  const [a, b = a] = texto.trim().split(":");
  const p = a ? leerClave(a.replace(/\$/g, "")) : null;
  const q = b ? leerClave(b.replace(/\$/g, "")) : null;
  if (!p || !q) return null;
  if (Math.max(p.c, q.c) >= HOJA.maxColumnas || Math.max(p.r, q.r) >= HOJA.maxFilas) return null;
  return rangoEntre(p, q);
}

/**
 * Lo que dibuja una gráfica a partir de un rango: columnas (nombres) y filas
 * (etiqueta + un número por serie), el formato que espera `datosDeGrafica`.
 * La primera columna son las etiquetas. La primera fila son los nombres de las
 * series si tiene texto; si son todo números, son datos y las series se llaman
 * por su letra. Con una sola columna, las etiquetas son 1, 2, 3…
 */
export function datosDeRango(h: DatosHoja, g: Rango): { columnas: string[]; filas: string[][] } {
  const calc = calcular(h);
  const texto = (c: number, r: number) => {
    const k = clave(c, r);
    return mostrar(calc.valor(c, r), formatoDe(h.celdas[k], h.estilos[k]));
  };
  // Los números van crudos (12000, no «$12,000.00»; 0.15 de un porcentaje, como 15).
  const numero = (c: number, r: number) => {
    const v = calc.valor(c, r);
    if (typeof v !== "number") return "";
    const k = clave(c, r);
    return String(formatoDe(h.celdas[k], h.estilos[k]) === "porcentaje" ? Number((v * 100).toPrecision(12)) : v);
  };
  const unaColumna = g.c1 === g.c2;
  const cSeries = unaColumna ? [g.c1] : Array.from({ length: g.c2 - g.c1 }, (_, i) => g.c1 + 1 + i);
  const cabecera = g.r2 > g.r1 && cSeries.some((c) => {
    const v = calc.valor(c, g.r1);
    return typeof v === "string" && v.trim() !== "";
  });
  const desde = cabecera ? g.r1 + 1 : g.r1;
  const columnas = [unaColumna ? "" : cabecera ? texto(g.c1, g.r1) : "", ...cSeries.map((c) => (cabecera ? texto(c, g.r1) || letra(c) : letra(c)))];
  const filas: string[][] = [];
  for (let r = desde; r <= g.r2; r++) {
    const etiqueta = unaColumna ? String(r - desde + 1) : texto(g.c1, r);
    const valores = cSeries.map((c) => numero(c, r));
    if (!etiqueta && valores.every((v) => v === "")) continue;
    filas.push([etiqueta, ...valores]);
  }
  return { columnas, filas };
}

/** El rectángulo que de verdad tiene algo: para exportar sin filas vacías de sobra. */
export function rangoUsado(h: Pick<DatosHoja, "celdas">): { columnas: number; filas: number } {
  let columnas = 0;
  let filas = 0;
  for (const k of Object.keys(h.celdas)) {
    const p = leerClave(k);
    if (!p) continue;
    columnas = Math.max(columnas, p.c + 1);
    filas = Math.max(filas, p.r + 1);
  }
  return { columnas, filas };
}

/** La hoja como texto visible, fila por fila (CSV, PDF, texto plano, IA). */
export function valoresVisibles(h: DatosHoja): string[][] {
  const calc = calcular(h);
  const { columnas, filas } = rangoUsado(h);
  const out: string[][] = [];
  for (let r = 0; r < filas; r++) {
    const fila: string[] = [];
    for (let c = 0; c < columnas; c++) {
      const k = clave(c, r);
      fila.push(mostrar(calc.valor(c, r), formatoDe(h.celdas[k], h.estilos[k])));
    }
    out.push(fila);
  }
  return out;
}

/** Texto pegado de Excel/Sheets (TSV, con comillas para celdas con saltos) → rejilla. */
export function leerTsv(texto: string): string[][] {
  const t = texto.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = "";
  let i = 0;
  let enComillas = false;
  while (i < t.length) {
    const ch = t[i]!;
    if (enComillas) {
      if (ch === '"' && t[i + 1] === '"') {
        celda += '"';
        i += 2;
        continue;
      }
      if (ch === '"') {
        enComillas = false;
        i++;
        continue;
      }
      celda += ch;
      i++;
      continue;
    }
    if (ch === '"' && celda === "") {
      enComillas = true;
      i++;
      continue;
    }
    if (ch === "\t") {
      fila.push(celda);
      celda = "";
    } else if (ch === "\n") {
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = "";
    } else celda += ch;
    i++;
  }
  fila.push(celda);
  filas.push(fila);
  return filas;
}

export function aTsv(filas: string[][]): string {
  return filas.map((f) => f.map((c) => (/[\t\n"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join("\t")).join("\n");
}

// ── Pegar y rellenar ─────────────────────────────────────────────────────────

export interface Pos {
  c: number;
  r: number;
}
export interface Rango {
  c1: number;
  r1: number;
  c2: number;
  r2: number;
}

export function rangoEntre(a: Pos, b: Pos): Rango {
  return { c1: Math.min(a.c, b.c), r1: Math.min(a.r, b.r), c2: Math.max(a.c, b.c), r2: Math.max(a.r, b.r) };
}

/** «B3» o «A1:C4». */
export function nombreRango(g: Rango): string {
  const a = clave(g.c1, g.r1);
  return g.c1 === g.c2 && g.r1 === g.r2 ? a : `${a}:${clave(g.c2, g.r2)}`;
}

function poner(celdas: Record<string, string>, estilos: Record<string, EstiloCelda>, k: string, crudo: string | undefined, estilo: EstiloCelda | undefined) {
  const t = crudo?.slice(0, HOJA.celda);
  if (t && t.trim()) celdas[k] = t;
  else delete celdas[k];
  if (estilo && Object.keys(estilo).length) estilos[k] = estilo;
  else delete estilos[k];
}

/** Agranda la hoja para que quepa hasta (c, r), sin pasar del máximo. */
function crecer(h: DatosHoja, c: number, r: number): Pick<DatosHoja, "columnas" | "filas"> {
  return { columnas: Math.min(HOJA.maxColumnas, Math.max(h.columnas, c + 1)), filas: Math.min(HOJA.maxFilas, Math.max(h.filas, r + 1)) };
}

/**
 * Pega una rejilla en `destino`. Con `origen` (lo copiado de esta misma
 * página) las fórmulas se desplazan como en Excel; sin él (texto de fuera) se
 * pega tal cual. Un solo valor sobre un rango elegido lo llena entero.
 */
export function pegar(
  h: DatosHoja,
  destino: Pos,
  crudos: (string | undefined)[][],
  op: { origen?: Pos; estilos?: (EstiloCelda | undefined)[][]; llenar?: Rango } = {}
): DatosHoja {
  const celdas = { ...h.celdas };
  const estilos = { ...h.estilos };
  const una = crudos.length === 1 && crudos[0]?.length === 1;
  const g: Rango =
    una && op.llenar && (op.llenar.c2 > op.llenar.c1 || op.llenar.r2 > op.llenar.r1)
      ? op.llenar
      : { c1: destino.c, r1: destino.r, c2: destino.c + Math.max(0, ...crudos.map((f) => f.length)) - 1, r2: destino.r + crudos.length - 1 };
  let maxC = 0;
  let maxR = 0;
  for (let r = g.r1; r <= Math.min(g.r2, HOJA.maxFilas - 1); r++) {
    for (let c = g.c1; c <= Math.min(g.c2, HOJA.maxColumnas - 1); c++) {
      const i = una ? 0 : r - g.r1;
      const j = una ? 0 : c - g.c1;
      if (!una && j >= (crudos[i]?.length ?? 0)) continue;
      let crudo = crudos[i]?.[j];
      if (crudo !== undefined && op.origen && esFormula(crudo)) crudo = desplazarFormula(crudo, c - (op.origen.c + j), r - (op.origen.r + i));
      poner(celdas, estilos, clave(c, r), crudo, op.estilos?.[i]?.[j] ?? (op.estilos ? undefined : h.estilos[clave(c, r)]));
      maxC = Math.max(maxC, c);
      maxR = Math.max(maxR, r);
    }
  }
  return { ...h, ...crecer(h, maxC, maxR), celdas, estilos };
}

/** Lo que ya no queda: borra contenido (y, si se pide, formato) de un rango. */
export function limpiar(h: DatosHoja, g: Rango, conFormato = false): DatosHoja {
  const celdas = { ...h.celdas };
  const estilos = { ...h.estilos };
  for (let r = g.r1; r <= g.r2; r++)
    for (let c = g.c1; c <= g.c2; c++) {
      delete celdas[clave(c, r)];
      if (conFormato) delete estilos[clave(c, r)];
    }
  return { ...h, celdas, estilos };
}

/** Un número escrito tal cual (sin «$» ni «%»), para continuar series. */
function numeroLlano(crudo: string | undefined): number | null {
  if (crudo === undefined || esFormula(crudo) || /[$%]/.test(crudo)) return null;
  const v = valorLiteral(crudo);
  return typeof v === "number" ? v : null;
}

/**
 * El tirador de relleno: lleva `origen` hasta cubrir `destino` (que lo
 * contiene y crece en un solo eje). Las fórmulas se copian desplazadas; dos
 * o más números en progresión continúan la serie (1, 2 → 3, 4…); lo demás
 * se repite.
 */
export function rellenar(h: DatosHoja, origen: Rango, destino: Rango): DatosHoja {
  const celdas = { ...h.celdas };
  const estilos = { ...h.estilos };
  const vertical = destino.r1 !== origen.r1 || destino.r2 !== origen.r2;
  const largo = vertical ? origen.r2 - origen.r1 + 1 : origen.c2 - origen.c1 + 1;
  const lineas = vertical ? [origen.c1, origen.c2] : [origen.r1, origen.r2];
  for (let l = lineas[0]!; l <= lineas[1]!; l++) {
    const fuente = (i: number) => (vertical ? clave(l, origen.r1 + i) : clave(origen.c1 + i, l));
    const nums = Array.from({ length: largo }, (_, i) => numeroLlano(h.celdas[fuente(i)]));
    const paso = largo >= 2 && nums.every((n) => n !== null) ? nums[1]! - nums[0]! : null;
    const serie = paso !== null && nums.every((n, i) => Math.abs(n! - (nums[0]! + paso * i)) < 1e-9);
    const desde = vertical ? destino.r1 : destino.c1;
    const hasta = vertical ? destino.r2 : destino.c2;
    const inicio = vertical ? origen.r1 : origen.c1;
    for (let p = desde; p <= hasta; p++) {
      if (p >= inicio && p < inicio + largo) continue;
      const k = vertical ? clave(l, p) : clave(p, l);
      const d = p - inicio;
      const i = ((d % largo) + largo) % largo;
      const kOrigen = fuente(i);
      let crudo = h.celdas[kOrigen];
      if (serie) crudo = String(Number((nums[0]! + paso! * d).toPrecision(15)));
      else if (crudo !== undefined && esFormula(crudo)) crudo = desplazarFormula(crudo, vertical ? 0 : d - i, vertical ? d - i : 0);
      poner(celdas, estilos, k, crudo, h.estilos[kOrigen]);
    }
  }
  return { ...h, ...crecer(h, destino.c2, destino.r2), celdas, estilos };
}

/** Σ: la suma de los números justo encima (o, si no hay, a la izquierda). */
export function autosuma(h: DatosHoja, p: Pos): string {
  const calc = calcular(h);
  const esNum = (c: number, r: number) => typeof calc.valor(c, r) === "number";
  let r = p.r - 1;
  while (r >= 0 && esNum(p.c, r)) r--;
  if (r < p.r - 1) return `=SUMA(${clave(p.c, r + 1)}:${clave(p.c, p.r - 1)})`;
  let c = p.c - 1;
  while (c >= 0 && esNum(c, p.r)) c--;
  if (c < p.c - 1) return `=SUMA(${clave(c + 1, p.r)}:${clave(p.c - 1, p.r)})`;
  return "=SUMA()";
}

/** ¿Se puede meter una referencia en esta posición de la fórmula? (tras «=», «(», un operador o separador) */
export function admiteReferencia(texto: string, cursor: number): boolean {
  if (!texto.startsWith("=")) return false;
  const antes = texto.slice(0, cursor).trimEnd();
  return /[=(+\-*/^&,;<>:]$/.test(antes);
}

/** Las funciones que empiezan como lo último que se escribió («=SU» → SUMA, SUMAR.SI). */
export function funcionesSugeridas(texto: string, cursor: number): { desde: number; nombres: string[] } | null {
  if (!texto.startsWith("=")) return null;
  const m = /(^|[=(+\-*/^&,;<>:\s])([A-Za-zÁÉÍÓÚÑáéíóúñ][A-Za-zÁÉÍÓÚÑáéíóúñ.]*)$/.exec(texto.slice(0, cursor));
  if (!m) return null;
  const parcial = quitarAcentos(m[2]!).toUpperCase();
  // Una referencia a medio escribir («B», «AB») también empieza con letras: se sugiere igual.
  const nombres = FUNCIONES.filter((f) => f.startsWith(parcial) && f !== parcial).slice(0, 6);
  return nombres.length ? { desde: cursor - m[2]!.length, nombres } : null;
}

/**
 * Al guardar una celda, la fórmula queda como en Excel: funciones con su
 * nombre en español y en mayúsculas (`=sum(b1:b2)` → `=SUMA(B1:B2)`),
 * referencias en mayúsculas y lógicos como VERDADERO/FALSO. Lo demás, igual.
 */
export function normalizarFormula(crudo: string): string {
  if (!esFormula(crudo)) return crudo;
  const cuerpo = crudo.slice(1);
  const toks = tokenizar(cuerpo);
  if (!toks) return crudo;
  let out = "";
  let i = 0;
  toks.forEach((t, n) => {
    let nuevo: string | null = null;
    if (t.t === "ref") nuevo = cuerpo.slice(t.i, t.j).toUpperCase();
    else if (t.t === "id") {
      const may = quitarAcentos(t.v).toUpperCase();
      if (toks[n + 1]?.t === "(") nuevo = nombreCanonico(t.v) ?? null;
      else if (may === "VERDADERO" || may === "TRUE") nuevo = "VERDADERO";
      else if (may === "FALSO" || may === "FALSE") nuevo = "FALSO";
    }
    if (nuevo === null) return;
    out += cuerpo.slice(i, t.i) + nuevo;
    i = t.j;
  });
  return `=${out}${cuerpo.slice(i)}`;
}
