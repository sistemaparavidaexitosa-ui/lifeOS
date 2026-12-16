/**
 * Un .xlsx mínimo, sin dependencias (D-215).
 *
 * Un xlsx es un zip de unos pocos XML. Para exportar tablas de texto y números
 * basta con: hojas con celdas en línea (`inlineStr`), una fila de encabezado en
 * negritas y columnas con ancho razonable. El zip va SIN compresión (método
 * «stored»): es válido para Excel, Numbers y Google Sheets, y evita traer una
 * librería entera por unos KB de más.
 */

/** Una celda con fórmula, formato o negritas (las hojas de cálculo, D-217). */
export interface CeldaRica {
  /** El valor ya calculado (Excel recalcula al abrir, pero lo muestra mientras). */
  v: string | number | boolean | null;
  /** La fórmula tal como la guarda Excel: sin «=», en inglés, con comas. */
  f?: string;
  /** Un error ya calculado («#¡DIV/0!»…). */
  error?: string;
  b?: boolean;
  formato?: "numero" | "moneda" | "porcentaje" | "texto";
}

export type Celda = string | number | null | CeldaRica;

export interface Hoja {
  nombre: string;
  filas: Celda[][];
  /** Índices de las filas que van en negritas (encabezados). */
  negritas?: number[];
  /** Ancho de cada columna, en caracteres; sin él, según el contenido. */
  anchos?: number[];
}

/** Estilo (índice en cellXfs) = negritas + 2 × formato. El 1 sigue siendo «negritas». */
const FORMATOS_XLSX = [undefined, "numero", "moneda", "porcentaje", "texto"] as const;
function estiloDe(b: boolean, formato: CeldaRica["formato"]): number {
  return (b ? 1 : 0) + 2 * Math.max(0, FORMATOS_XLSX.indexOf(formato));
}

function errorExcel(e: string): string {
  const k = e.replace(/[¡¿]/g, "");
  return ({ "#VALOR!": "#VALUE!", "#NOMBRE?": "#NAME?", "#CIRC!": "#REF!", "#ERROR!": "#VALUE!" } as Record<string, string>)[k] ?? k;
}

// ── zip «stored» ─────────────────────────────────────────────────────────────

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(datos: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < datos.length; i++) c = TABLA_CRC[(c ^ datos[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function crearZip(archivos: { ruta: string; datos: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const locales: Uint8Array[] = [];
  const centrales: Uint8Array[] = [];
  let desplazamiento = 0;
  // 1980-01-01 00:00 en formato DOS: fecha y hora fijas, salida determinista.
  const FECHA = (0 << 9) | (1 << 5) | 1;

  for (const a of archivos) {
    const nombre = enc.encode(a.ruta);
    const crc = crc32(a.datos);
    const local = new Uint8Array(30 + nombre.length);
    const v = new DataView(local.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x0800, true); // nombres en UTF-8
    v.setUint16(8, 0, true); // stored
    v.setUint16(10, 0, true);
    v.setUint16(12, FECHA, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, a.datos.length, true);
    v.setUint32(22, a.datos.length, true);
    v.setUint16(26, nombre.length, true);
    v.setUint16(28, 0, true);
    local.set(nombre, 30);

    const central = new Uint8Array(46 + nombre.length);
    const w = new DataView(central.buffer);
    w.setUint32(0, 0x02014b50, true);
    w.setUint16(4, 20, true);
    w.setUint16(6, 20, true);
    w.setUint16(8, 0x0800, true);
    w.setUint16(10, 0, true);
    w.setUint16(12, 0, true);
    w.setUint16(14, FECHA, true);
    w.setUint32(16, crc, true);
    w.setUint32(20, a.datos.length, true);
    w.setUint32(24, a.datos.length, true);
    w.setUint16(28, nombre.length, true);
    w.setUint32(42, desplazamiento, true);
    central.set(nombre, 46);

    locales.push(local, a.datos);
    centrales.push(central);
    desplazamiento += local.length + a.datos.length;
  }

  const tamCentral = centrales.reduce((s, c) => s + c.length, 0);
  const fin = new Uint8Array(22);
  const f = new DataView(fin.buffer);
  f.setUint32(0, 0x06054b50, true);
  f.setUint16(8, archivos.length, true);
  f.setUint16(10, archivos.length, true);
  f.setUint32(12, tamCentral, true);
  f.setUint32(16, desplazamiento, true);

  const partes = [...locales, ...centrales, fin];
  const total = partes.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

// ── xlsx ─────────────────────────────────────────────────────────────────────

function xml(s: string): string {
  return s
    // Caracteres de control que XML 1.0 no admite.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** «A», «B», …, «Z», «AA»… */
export function letraColumna(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Nombres de hoja válidos para Excel: ≤ 31, sin `[]:*?/\`, únicos. */
export function nombresDeHoja(nombres: string[]): string[] {
  const usados = new Set<string>();
  return nombres.map((n) => {
    const base = (n.replace(/[[\]:*?/\\]/g, " ").replace(/^'+|'+$/g, "").trim() || "Hoja").slice(0, 31);
    let nombre = base;
    for (let k = 2; usados.has(nombre.toLowerCase()); k++) {
      const sufijo = ` (${k})`;
      nombre = base.slice(0, 31 - sufijo.length) + sufijo;
    }
    usados.add(nombre.toLowerCase());
    return nombre;
  });
}

function hojaXml(h: Hoja): string {
  const negritas = new Set(h.negritas ?? []);
  const anchos: number[] = [];
  const filas = h.filas
    .map((fila, r) => {
      const celdas = fila
        .map((v, c) => {
          const ref = `${letraColumna(c)}${r + 1}`;
          if (v !== null && typeof v === "object") {
            anchos[c] = Math.max(anchos[c] ?? 8, Math.min(60, String(v.v ?? "").length + 2));
            const n = estiloDe(Boolean(v.b) || negritas.has(r), v.formato);
            const s = n ? ` s="${n}"` : "";
            const f = v.f ? `<f>${xml(v.f)}</f>` : "";
            if (v.error) return `<c r="${ref}"${s} t="e">${f}<v>${xml(errorExcel(v.error))}</v></c>`;
            if (typeof v.v === "number" && Number.isFinite(v.v)) return `<c r="${ref}"${s}>${f}<v>${v.v}</v></c>`;
            if (typeof v.v === "boolean") return `<c r="${ref}"${s} t="b">${f}<v>${v.v ? 1 : 0}</v></c>`;
            if (f) return `<c r="${ref}"${s} t="str">${f}<v>${xml(String(v.v ?? ""))}</v></c>`;
            if (v.v === null || v.v === "") return "";
            return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(String(v.v))}</t></is></c>`;
          }
          const largo = v === null ? 0 : String(v).length;
          anchos[c] = Math.max(anchos[c] ?? 8, Math.min(60, largo + 2));
          if (v === null || v === "") return "";
          const s = negritas.has(r) ? ' s="1"' : "";
          if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
          return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(String(v))}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${celdas}</row>`;
    })
    .join("");
  if (h.anchos) h.anchos.forEach((w, i) => (anchos[i] = Math.max(4, Math.min(80, w))));
  const cols = anchos.length
    ? `<cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${filas}</sheetData></worksheet>`;
}

/** 0 General, 4 «#,##0.00», 164 moneda, 10 «0.00%», 49 texto; cada uno sin y con negritas. */
const CELL_XFS = `<cellXfs count="10">${[0, 4, 164, 10, 49]
  .map((fmt) =>
    [0, 1]
      .map((font) => `<xf numFmtId="${fmt}" fontId="${font}" fillId="0" borderId="0" xfId="0"${fmt ? ' applyNumberFormat="1"' : ""}${font ? ' applyFont="1"' : ""}/>`)
      .join("")
  )
  .join("")}</cellXfs>`;

export function crearXlsx(hojasEntrada: Hoja[]): Uint8Array {
  const hojas = hojasEntrada.length ? hojasEntrada : [{ nombre: "Hoja", filas: [] }];
  const nombres = nombresDeHoja(hojas.map((h) => h.nombre));
  const enc = new TextEncoder();
  const archivo = (ruta: string, texto: string) => ({ ruta, datos: enc.encode(texto) });
  const cabecera = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  return crearZip([
    archivo(
      "[Content_Types].xml",
      `${cabecera}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join("")}</Types>`
    ),
    archivo(
      "_rels/.rels",
      `${cabecera}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
    ),
    archivo(
      "xl/workbook.xml",
      `${cabecera}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres
        .map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`
    ),
    archivo(
      "xl/_rels/workbook.xml.rels",
      `${cabecera}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join("")}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
    ),
    archivo(
      "xl/styles.xml",
      `${cabecera}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${CELL_XFS}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
    ),
    ...hojas.map((h, i) => archivo(`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h)))
  ]);
}
