// src/lib/domain/centro/ia/mostrar.ts
// De lo que pide el agente (o de las filas de una tarjeta) a secciones del
// registro del Centro. Puro. Lo que salga de aquí lo valida después
// `validarPorSeccion`: una sección mal formada no sale, las demás sí.
import { LIMITES, recortar } from "../runtime/secciones.ts";
import type { AnySection } from "../runtime/types.ts";

export const TIPOS_MOSTRAR = ["metricas", "lista", "tabla", "grafica", "progreso", "ir_a", "insight"] as const;
export type TipoMostrar = (typeof TIPOS_MOSTRAR)[number];

type Crudo = Record<string, unknown>;

function texto(v: unknown, max: number): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : typeof v === "object" ? JSON.stringify(v) : String(v);
  return recortar(s, max);
}

function textoONull(v: unknown, max: number): string | null {
  const t = texto(v, max);
  return t ? t : null;
}

function hrefInterno(v: unknown): string | null {
  return typeof v === "string" && /^\/[a-z0-9\-/_?=&%.]*$/i.test(v) && !v.startsWith("//") ? v : null;
}

function lista(v: unknown): Crudo[] {
  return Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Crudo[]) : [];
}

/** Una sección a partir de los argumentos de `mostrar`. `null` si no hay nada que pintar. */
export function seccionDeMostrar(args: Crudo, id: string): AnySection | null {
  const tipo = args.tipo as TipoMostrar;
  const titulo = texto(args.titulo, 80) || "Resultado";
  const items = lista(args.items).slice(0, 30);
  switch (tipo) {
    case "metricas":
      if (!items.length) return null;
      return {
        id,
        kind: "metricas",
        data: { titulo: textoONull(args.titulo, 80), items: items.slice(0, 8).map((i) => ({ etiqueta: texto(i.etiqueta ?? i.titulo, 60) || "—", valor: texto(i.valor, LIMITES.metricaValor) || "—" })) }
      };
    case "lista":
      if (!items.length) return null;
      return {
        id,
        kind: "lista",
        data: {
          titulo,
          items: items.map((i, n) => ({
            id: texto(i.id, 64) || `${id}-${n}`,
            titulo: texto(i.titulo ?? i.etiqueta, LIMITES.itemTitulo) || "—",
            detalle: textoONull(i.detalle, LIMITES.itemDetalle),
            estado: textoONull(i.estado, LIMITES.itemEstado),
            href: hrefInterno(i.href)
          }))
        }
      };
    case "progreso":
      if (!items.length) return null;
      return {
        id,
        kind: "progreso",
        data: {
          titulo,
          items: items.map((i, n) => ({
            id: texto(i.id, 64) || `${id}-${n}`,
            titulo: texto(i.titulo ?? i.etiqueta, LIMITES.itemTitulo) || "—",
            detalle: textoONull(i.detalle, LIMITES.itemDetalle),
            pct: Math.max(0, Math.min(100, Math.round(Number(i.pct) || 0))),
            valor: texto(i.valor, LIMITES.metricaValor),
            href: hrefInterno(i.href)
          }))
        }
      };
    case "tabla": {
      const columnas = (Array.isArray(args.columnas) ? args.columnas : []).slice(0, 6).map((c) => texto(c, LIMITES.columna) || "—");
      const filas = (Array.isArray(args.filas) ? args.filas : []).slice(0, 30).filter(Array.isArray) as unknown[][];
      if (!columnas.length || !filas.length) return null;
      return {
        id,
        kind: "table",
        data: { titulo, columnas, filas: filas.map((f, n) => ({ id: `${id}-${n}`, celdas: columnas.map((_, c) => texto(f[c], LIMITES.celda)), href: null })) }
      };
    }
    case "grafica": {
      const g = (args.grafica && typeof args.grafica === "object" ? args.grafica : args) as Crudo;
      const puntos = lista(g.puntos)
        .map((p) => ({ x: texto(p.x, 40), y: Number(p.y) }))
        .filter((p) => p.x && Number.isFinite(p.y))
        .slice(0, 120);
      if (puntos.length < 2) return null;
      return { id, kind: "chart", data: { titulo, tipo: g.tipo === "barras" ? "barras" : "linea", unidad: texto(g.unidad, 12), puntos } };
    }
    case "ir_a": {
      const destinos = items
        .map((i) => ({ etiqueta: texto(i.etiqueta ?? i.titulo, 60), href: hrefInterno(i.href) }))
        .filter((d): d is { etiqueta: string; href: string } => !!d.etiqueta && !!d.href)
        .slice(0, 6);
      return destinos.length ? { id, kind: "irA", data: { destinos } } : null;
    }
    case "insight": {
      const t = texto(args.texto ?? args.titulo, 400);
      return t ? { id, kind: "insight", data: { texto: t } } : null;
    }
    default:
      return null;
  }
}

export const SECCIONES_DE_TARJETA = ["metricas", "lista", "table", "chart", "progreso"] as const;
export type SeccionDeTarjeta = (typeof SECCIONES_DE_TARJETA)[number];

function col(fila: Crudo, nombre: unknown, defecto: number): unknown {
  if (typeof nombre === "string" && nombre in fila) return fila[nombre];
  return Object.values(fila)[defecto];
}

/**
 * Las filas de la consulta de una tarjeta, pintadas según su sección.
 * `parametros` nombra columnas (`etiqueta`, `valor`, `titulo`, `detalle`,
 * `estado`, `x`, `y`, `actual`, `meta`, `unidad`, `tipo`); sin ellos se usan
 * las columnas en orden.
 */
export function seccionDeTarjeta(t: { id: string; titulo: string; seccion: SeccionDeTarjeta; parametros: Crudo }, filas: Crudo[]): AnySection | null {
  const p = t.parametros ?? {};
  const id = `tarjeta-${t.id}`;
  if (!filas.length) return { id, kind: "metricas", data: { titulo: t.titulo, items: [{ etiqueta: "Sin datos", valor: "—" }] } };
  switch (t.seccion) {
    case "metricas":
      if (filas.length === 1 && !p.etiqueta) {
        return seccionDeMostrar({ tipo: "metricas", titulo: t.titulo, items: Object.entries(filas[0]!).map(([k, v]) => ({ etiqueta: k.replace(/_/g, " "), valor: v })) }, id);
      }
      return seccionDeMostrar({ tipo: "metricas", titulo: t.titulo, items: filas.map((f) => ({ etiqueta: col(f, p.etiqueta, 0), valor: col(f, p.valor, 1) })) }, id);
    case "lista":
      return seccionDeMostrar(
        { tipo: "lista", titulo: t.titulo, items: filas.map((f) => ({ id: f.id, titulo: col(f, p.titulo, 0), detalle: p.detalle ? f[String(p.detalle)] : undefined, estado: p.estado ? f[String(p.estado)] : undefined })) },
        id
      );
    case "table": {
      const columnas = Object.keys(filas[0]!).filter((c) => c !== "id").slice(0, 6);
      return seccionDeMostrar({ tipo: "tabla", titulo: t.titulo, columnas: columnas.map((c) => c.replace(/_/g, " ")), filas: filas.map((f) => columnas.map((c) => f[c])) }, id);
    }
    case "chart":
      return seccionDeMostrar({ tipo: "grafica", titulo: t.titulo, grafica: { tipo: p.tipo, unidad: p.unidad, puntos: filas.map((f) => ({ x: col(f, p.x, 0), y: col(f, p.y, 1) })) } }, id);
    case "progreso":
      return seccionDeMostrar(
        {
          tipo: "progreso",
          titulo: t.titulo,
          items: filas.map((f) => {
            const actual = Number(col(f, p.actual, 1));
            const meta = Number(col(f, p.meta, 2));
            return { id: f.id, titulo: col(f, p.titulo, 0), pct: meta > 0 ? (actual / meta) * 100 : 0, valor: `${texto(actual, 20)} / ${texto(meta, 20)}` };
          })
        },
        id
      );
  }
}
