"use client";

// Una hoja de cálculo dentro de un board (D-217, simplificada en D-219):
// celdas que son campos de texto, fórmulas con «=» (+ − × ÷, SUMA…) y
// gráficas desde la hoja. El motor (puro y probado) vive en hoja-calculo.ts.

import { useEffect, useMemo, useRef, useState } from "react";
import MenuSurface from "@/components/MenuSurface";
import { NOMBRE_FORMA, nuevoId, type Bloque, type FormaGrafica } from "@/lib/domain/execution/board-bloques.ts";
import Grafica from "./Grafica";
import {
  alineacionDe,
  calcular,
  clave,
  datosDeRango,
  esError,
  esFormula,
  formatoDe,
  HOJA,
  insertarOBorrar,
  leerClave,
  leerRango,
  leerTsv,
  letra,
  MAX_GRAFICAS_HOJA,
  mostrar,
  normalizarFormula,
  pegar,
  rangoUsado,
  aTsv,
  cambiarAlto,
  cambiarAncho,
  darEstilo,
  limpiar,
  nombreRango,
  rangoEntre,
  todasCon,
  type DatosHoja,
  type Eje,
  type GraficaHoja,
  type Pos,
  type Rango
} from "@/lib/domain/execution/hoja-calculo.ts";

type BloqueHoja = Extract<Bloque, { tipo: "hoja" }>;


export default function HojaCalculo({ bloque: b, editable, onCambio }: { bloque: BloqueHoja; editable: boolean; onCambio: (b: Bloque) => void }) {
  const calc = useMemo(() => calcular(b), [b]);

  if (!editable) return <HojaLectura b={b} calc={calc} />;
  return <HojaEditable b={b} calc={calc} onCambio={onCambio} />;
}

// ── Solo lectura (y PDF) ─────────────────────────────────────────────────────

function HojaLectura({ b, calc }: { b: BloqueHoja; calc: ReturnType<typeof calcular> }) {
  const { columnas, filas } = rangoUsado(b);
  return (
    <div className="hc hc-lectura">
      {b.titulo && <div className="bd-tabla-titulo">{b.titulo}</div>}
      {filas > 0 && (
        <div className="hc-marco">
          <table className="hc-tabla">
            <tbody>
              {Array.from({ length: filas }, (_, r) => (
                <tr key={r} style={b.altos?.[String(r)] ? { height: b.altos[String(r)] } : undefined}>
                  {Array.from({ length: columnas }, (_, c) => {
                    const k = clave(c, r);
                    const v = calc.valor(c, r);
                    const e = b.estilos[k];
                    return (
                      <td key={c} data-a={alineacionDe(v, e)} data-b={e?.b || undefined} data-w={e?.w || undefined} data-error={esError(v) || undefined} style={{ minWidth: Math.min(b.anchos[c] ?? HOJA.anchoInicial, 200) }}>
                        {mostrar(v, formatoDe(b.celdas[k], e))}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <GraficasDeHoja b={b} />
    </div>
  );
}

// ── Gráficas desde la hoja (D-218) ───────────────────────────────────────────

const FORMAS: FormaGrafica[] = ["barras", "lineas", "area", "pastel"];

/**
 * Las gráficas leen su rango de la hoja en cada dibujo: cambiar un número la
 * redibuja. Editable: título, tipo, «usar la selección» y quitar.
 */
function GraficasDeHoja({
  b,
  seleccion,
  onCambio
}: {
  b: BloqueHoja;
  /** La selección actual de la hoja («B2:D7»), para volver a apuntar una gráfica. */
  seleccion?: string;
  onCambio?: (graficas: GraficaHoja[]) => void;
}) {
  const graficas = b.graficas ?? [];
  if (!graficas.length) return null;
  const cambiar = (id: string, cambio: Partial<GraficaHoja>) => onCambio?.(graficas.map((g) => (g.id === id ? { ...g, ...cambio } : g)));
  return (
    <div className="hc-graficas">
      {graficas.map((g) => {
        const rango = leerRango(g.rango);
        const datos = rango ? datosDeRango(b, rango) : { columnas: ["", ""], filas: [] };
        const conDatos = datos.filas.some((f) => f.slice(1).some((v) => v !== ""));
        return (
          <figure key={g.id} className="bd-grafica hc-grafica">
            {onCambio ? (
              <input
                className="bd-tabla-titulo"
                value={g.titulo}
                maxLength={200}
                placeholder="Título de la gráfica"
                aria-label="Título de la gráfica"
                onChange={(e) => cambiar(g.id, { titulo: e.target.value })}
              />
            ) : (
              g.titulo && <figcaption className="bd-tabla-titulo">{g.titulo}</figcaption>
            )}
            {onCambio && (
              <div className="bd-grafica-barra bd-no-imprimir">
                <div className="bd-segmentos" role="radiogroup" aria-label="Tipo de gráfica">
                  {FORMAS.map((f) => (
                    <button key={f} type="button" role="radio" aria-checked={g.forma === f} className="bd-segmento" onClick={() => cambiar(g.id, { forma: f })}>
                      {NOMBRE_FORMA[f]}
                    </button>
                  ))}
                </div>
                <span className="hc-grafica-rango" title="Los datos de la gráfica">
                  Datos: {g.rango}
                </span>
                {seleccion && seleccion !== g.rango && seleccion.includes(":") && (
                  <button type="button" className="bd-mini" onClick={() => cambiar(g.id, { rango: seleccion })}>
                    Usar {seleccion}
                  </button>
                )}
                <button type="button" className="bd-mini hc-quitar" onClick={() => onCambio(graficas.filter((x) => x.id !== g.id))}>
                  Quitar
                </button>
              </div>
            )}
            {conDatos ? (
              <Grafica forma={g.forma} columnas={datos.columnas} filas={datos.filas} titulo={g.titulo} />
            ) : (
              <p className="bd-ayuda">Sin números en {g.rango}. Elige en la hoja las etiquetas (primera columna) y los valores, y pulsa «Usar…».</p>
            )}
          </figure>
        );
      })}
    </div>
  );
}

// Botones para escribir fórmulas sin buscar símbolos en el teclado del teléfono.
const OPERADORES: { texto: string; inserta: string; etiqueta: string }[] = [
  { texto: "=", inserta: "=", etiqueta: "Igual: empieza una operación" },
  { texto: "+", inserta: "+", etiqueta: "Sumar" },
  { texto: "−", inserta: "-", etiqueta: "Restar" },
  { texto: "×", inserta: "*", etiqueta: "Multiplicar" },
  { texto: "÷", inserta: "/", etiqueta: "Dividir" },
  { texto: "SUMA", inserta: "SUMA(", etiqueta: "Sumar un rango, p. ej. SUMA(A1:A5)" },
  { texto: ")", inserta: ")", etiqueta: "Cerrar paréntesis" }
];

// ── Zoom (D-220) ─────────────────────────────────────────────────────────────
// Botones − / % / + y pellizco con dos dedos sobre las celdas. Todo el tamaño
// sale de una variable CSS (`--hc-z`): durante el pellizco se cambia en el DOM
// directamente (sin re-render, para que vaya fluido) y al soltar se guarda.
// Es del dispositivo, no de la hoja: se recuerda en este navegador.

const ZOOM_MIN = 0.6;
const ZOOM_MAX = 2;
const PASOS_ZOOM = [0.6, 0.75, 0.9, 1, 1.25, 1.5, 1.75, 2];
const CLAVE_ZOOM = "lifeos:hoja-zoom";
const acotarZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

function useZoomHoja(raiz: React.RefObject<HTMLDivElement | null>, marco: React.RefObject<HTMLDivElement | null>) {
  const [zoom, setZoomEstado] = useState(1);
  const actual = useRef(1);

  useEffect(() => {
    const guardado = Number(localStorage.getItem(CLAVE_ZOOM));
    if (guardado >= ZOOM_MIN && guardado <= ZOOM_MAX) {
      actual.current = guardado;
      setZoomEstado(guardado);
    }
  }, []);

  /** Cambia el zoom dejando quieto el punto (x, y) del marco (en px de pantalla, relativos a él). */
  function aplicar(z: number, x?: number, y?: number) {
    const m = marco.current;
    const anterior = actual.current;
    z = acotarZoom(z);
    if (z === anterior) return;
    const cx = x ?? (m ? m.clientWidth / 2 : 0);
    const cy = y ?? (m ? m.clientHeight / 2 : 0);
    const contenidoX = m ? (m.scrollLeft + cx) / anterior : 0;
    const contenidoY = m ? (m.scrollTop + cy) / anterior : 0;
    actual.current = z;
    raiz.current?.style.setProperty("--hc-z", String(z));
    if (m) {
      m.scrollLeft = contenidoX * z - cx;
      m.scrollTop = contenidoY * z - cy;
    }
  }

  function fijar(z: number) {
    aplicar(z);
    setZoomEstado(actual.current);
    try {
      localStorage.setItem(CLAVE_ZOOM, String(actual.current));
    } catch {
      /* modo privado: no se recuerda, y ya */
    }
  }

  // Pellizco con dos dedos sobre las celdas.
  useEffect(() => {
    const m = marco.current;
    if (!m) return;
    let inicio: { d: number; z: number } | null = null;
    const distancia = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const alEmpezar = (e: TouchEvent) => {
      if (e.touches.length === 2) inicio = { d: distancia(e.touches), z: actual.current };
    };
    const alMover = (e: TouchEvent) => {
      if (!inicio || e.touches.length !== 2) return;
      e.preventDefault();
      const caja = m.getBoundingClientRect();
      const x = (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2 - caja.left;
      const y = (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2 - caja.top;
      aplicar((inicio.z * distancia(e.touches)) / inicio.d, x, y);
    };
    const alTerminar = (e: TouchEvent) => {
      if (!inicio || e.touches.length >= 2) return;
      inicio = null;
      fijar(actual.current);
    };
    m.addEventListener("touchstart", alEmpezar, { passive: true });
    m.addEventListener("touchmove", alMover, { passive: false });
    m.addEventListener("touchend", alTerminar);
    m.addEventListener("touchcancel", alTerminar);
    return () => {
      m.removeEventListener("touchstart", alEmpezar);
      m.removeEventListener("touchmove", alMover);
      m.removeEventListener("touchend", alTerminar);
      m.removeEventListener("touchcancel", alTerminar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- aplicar/fijar solo leen refs
  }, []);

  const mas = () => fijar(PASOS_ZOOM.find((p) => p > actual.current + 0.001) ?? ZOOM_MAX);
  const menos = () => fijar([...PASOS_ZOOM].reverse().find((p) => p < actual.current - 0.001) ?? ZOOM_MIN);
  return { zoom, mas, menos, restablecer: () => fijar(1) };
}

function ControlZoom({ zoom, mas, menos, restablecer }: ReturnType<typeof useZoomHoja>) {
  return (
    <div className="hc-zoom bd-no-imprimir" role="group" aria-label="Zoom de la hoja">
      <button type="button" className="hc-zoom-boton" aria-label="Alejar" disabled={zoom <= ZOOM_MIN} onClick={menos}>
        −
      </button>
      <button type="button" className="hc-zoom-valor" aria-label="Zoom al 100 %" title="Volver al 100 %" onClick={restablecer}>
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" className="hc-zoom-boton" aria-label="Acercar" disabled={zoom >= ZOOM_MAX} onClick={mas}>
        +
      </button>
    </div>
  );
}

// ── Editable ─────────────────────────────────────────────────────────────────
//
// D-219: cada celda es un campo de texto normal; se toca y se escribe.
// D-221: vuelve el formato, sin pelearse con el dedo:
//  · Tocar la letra de una columna (o el número de una fila) la elige entera;
//    tocarla otra vez abre insertar/borrar. Su borde se arrastra para el ancho
//    (o el alto).
//  · Rangos: con el ratón, arrastrando o con Mayús. En el teléfono, el botón
//    «Seleccionar» cambia el dedo de escribir a elegir: se arrastra sobre las
//    celdas (o se tocan letras/números para sumar columnas/filas).
//  · La barra de formato (negritas, ajustar texto, ancho, alto, borrar) actúa
//    sobre lo elegido o sobre la celda que se escribe, sin cerrar el teclado.

type Campo = HTMLInputElement | HTMLTextAreaElement;

const dentro = (g: Rango | null, c: number, r: number) => !!g && c >= g.c1 && c <= g.c2 && r >= g.r1 && r <= g.r2;
const esUna = (g: Rango) => g.c1 === g.c2 && g.r1 === g.r2;
/** El alto normal en pantalla (en el teléfono las filas son más altas, para el dedo). */
const altoBase = () => (typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches ? 36 : HOJA.altoInicial);
/** Para que tocar un botón no le quite el foco a la celda (ni cierre el teclado). */
const sinRobarFoco = { onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };

function salirDeCelda() {
  const a = document.activeElement;
  if (a instanceof HTMLElement && a.classList.contains("hc-celda")) a.blur();
}

function HojaEditable({ b, calc, onCambio }: { b: BloqueHoja; calc: ReturnType<typeof calcular>; onCambio: (b: Bloque) => void }) {
  /** La celda que se está escribiendo y su texto (aún sin guardar). */
  const [editando, setEditando] = useState<{ k: string; texto: string } | null>(null);
  /** Lo elegido: una celda, un rango, columnas o filas enteras. */
  const [sel, setSel] = useState<Rango | null>(null);
  const ancla = useRef<Pos | null>(null);
  /** En el teléfono: el dedo elige en vez de escribir. */
  const [elegir, setElegir] = useState(false);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; eje: Eje; i: number } | null>(null);
  /** Ancho/alto mientras se arrastra un borde (se guarda al soltar). */
  const [tam, setTam] = useState<{ eje: Eje; i: number; px: number } | null>(null);
  const gesto = useRef<{ ancla: Pos; id: number; mouse: boolean; movido: boolean } | null>(null);
  const marco = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const zoom = useZoomHoja(raiz, marco);

  const datos = (): DatosHoja => ({
    columnas: b.columnas,
    filas: b.filas,
    celdas: b.celdas,
    estilos: b.estilos,
    anchos: b.anchos,
    ...(b.altos ? { altos: b.altos } : {}),
    ...(b.graficas ? { graficas: b.graficas } : {})
  });
  const cambiar = (h: DatosHoja) => {
    // Sin arrastrar los altos/gráficas de antes: si `h` ya no los trae, se fueron.
    const resto: BloqueHoja = { ...b };
    delete resto.altos;
    delete resto.graficas;
    onCambio({ ...resto, ...h });
  };

  const unaCelda = (k: string): Rango | null => {
    const p = leerClave(k);
    return p ? rangoEntre(p, p) : null;
  };
  /** Sobre qué actúa la barra de formato. */
  const objetivo: Rango | null = sel ?? (editando ? unaCelda(editando.k) : null);
  const columnasEnteras = !!sel && sel.r1 === 0 && sel.r2 === b.filas - 1;
  const filasEnteras = !!sel && sel.c1 === 0 && sel.c2 === b.columnas - 1;

  function guardar(k: string, texto: string) {
    const actual = b.celdas[k] ?? "";
    const limpio = normalizarFormula(texto.slice(0, HOJA.celda));
    if (limpio === actual || (!limpio.trim() && !actual)) return;
    const p = leerClave(k)!;
    cambiar(pegar(datos(), p, [[limpio]]));
  }

  const campoDe = (k: string) => marco.current?.querySelector<Campo>(`.hc-celda[data-k="${k}"]`) ?? null;
  const enfocar = (c: number, r: number) => campoDe(clave(c, r))?.focus();

  /** Mete texto donde está el cursor de la celda que se escribe (la barrita de operadores). */
  function meter(texto: string) {
    if (!editando) return;
    const el = campoDe(editando.k);
    if (!el) return;
    // Se escribe en el campo mismo (como una tecla) y el estado lo copia: así el
    // cursor se queda donde estaba, sin que el re-render lo mueva.
    if (texto === "=") {
      if (!el.value.startsWith("=")) el.setRangeText("=", 0, 0, "end");
      el.setSelectionRange(el.value.length, el.value.length);
    } else {
      el.setRangeText(texto, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, "end");
    }
    setEditando({ k: editando.k, texto: el.value });
    el.focus();
  }

  // ── Formato ──
  function alternar(marca: "b" | "w") {
    if (!objetivo) return;
    const pon = !todasCon(b, objetivo, marca);
    // Lo que se está escribiendo se guarda junto con el formato: «ajustar texto»
    // cambia el campo por otro (uno de varios renglones) y se perdería.
    const k = editando?.k;
    const p = k ? leerClave(k) : null;
    const base = k && p && normalizarFormula(editando.texto) !== (b.celdas[k] ?? "") ? pegar(datos(), p, [[normalizarFormula(editando.texto.slice(0, HOJA.celda))]]) : datos();
    cambiar(darEstilo(base, objetivo, marca === "b" ? { b: pon } : { w: pon }));
    if (marca === "w" && k)
      requestAnimationFrame(() => {
        const el = campoDe(k);
        el?.focus();
        el?.setSelectionRange(el.value.length, el.value.length);
      });
  }
  function ancho(delta: number) {
    if (!objetivo) return;
    cambiar(cambiarAncho(datos(), objetivo.c1, objetivo.c2, (b.anchos[objetivo.c1] ?? HOJA.anchoInicial) + delta));
  }
  function alto(delta: number) {
    if (!objetivo) return;
    cambiar(cambiarAlto(datos(), objetivo.r1, objetivo.r2, (b.altos?.[String(objetivo.r1)] ?? altoBase()) + delta));
  }

  // ── Elegir columnas y filas desde su cabecera ──
  function tocarCabecera(eje: Eje, i: number, e: React.MouseEvent<HTMLElement>) {
    salirDeCelda();
    const enteras = eje === "columna" ? columnasEnteras : filasEnteras;
    const sola = sel && (eje === "columna" ? sel.c1 === i && sel.c2 === i : sel.r1 === i && sel.r2 === i);
    if (enteras && sola && !e.shiftKey) {
      setMenu({ anchor: e.currentTarget, eje, i });
      return;
    }
    const a = ancla.current;
    // Con Mayús (o en modo «Seleccionar») se suman columnas/filas a las elegidas.
    if (enteras && a && (e.shiftKey || elegir)) {
      setSel(eje === "columna" ? { c1: Math.min(a.c, i), c2: Math.max(a.c, i), r1: 0, r2: b.filas - 1 } : { r1: Math.min(a.r, i), r2: Math.max(a.r, i), c1: 0, c2: b.columnas - 1 });
      return;
    }
    ancla.current = eje === "columna" ? { c: i, r: 0 } : { c: 0, r: i };
    setSel(eje === "columna" ? { c1: i, c2: i, r1: 0, r2: b.filas - 1 } : { r1: i, r2: i, c1: 0, c2: b.columnas - 1 });
  }

  // ── Ancho/alto arrastrando el borde de la cabecera ──
  function arrastrarBorde(e: React.PointerEvent<HTMLElement>, eje: Eje, i: number) {
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const z = zoom.zoom;
    const desde = eje === "columna" ? e.clientX : e.clientY;
    const base = eje === "columna" ? (b.anchos[i] ?? HOJA.anchoInicial) : (b.altos?.[String(i)] ?? altoBase());
    const [min, max] = eje === "columna" ? [HOJA.anchoMin, HOJA.anchoMax] : [HOJA.altoMin, HOJA.altoMax];
    let px = base;
    const mover = (ev: PointerEvent) => {
      px = Math.round(Math.min(max, Math.max(min, base + ((eje === "columna" ? ev.clientX : ev.clientY) - desde) / z)));
      setTam({ eje, i, px });
    };
    const fin = () => {
      el.removeEventListener("pointermove", mover);
      el.removeEventListener("pointerup", fin);
      el.removeEventListener("pointercancel", fin);
      setTam(null);
      if (px === base) return;
      // Si la columna es parte de las elegidas, cambian todas (como Excel).
      if (eje === "columna") {
        const todas = columnasEnteras && sel && i >= sel.c1 && i <= sel.c2;
        cambiar(cambiarAncho(datos(), todas ? sel.c1 : i, todas ? sel.c2 : i, px));
      } else {
        const todas = filasEnteras && sel && i >= sel.r1 && i <= sel.r2;
        cambiar(cambiarAlto(datos(), todas ? sel.r1 : i, todas ? sel.r2 : i, px));
      }
    };
    el.addEventListener("pointermove", mover);
    el.addEventListener("pointerup", fin);
    el.addEventListener("pointercancel", fin);
  }

  // ── Rangos arrastrando (ratón siempre; dedo en modo «Seleccionar») ──
  function celdaEn(x: number, y: number): Pos | null {
    const td = document.elementFromPoint(x, y)?.closest<HTMLElement>("td[data-k]");
    return td && marco.current?.contains(td) ? leerClave(td.dataset.k!) : null;
  }
  function alPresionar(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const td = (e.target as HTMLElement).closest<HTMLElement>("td[data-k]");
    if (!td) return;
    const p = leerClave(td.dataset.k!)!;
    const mouse = e.pointerType === "mouse";
    if (mouse && e.shiftKey && ancla.current) {
      e.preventDefault();
      salirDeCelda();
      setSel(rangoEntre(ancla.current, p));
      marco.current?.focus({ preventScroll: true });
      return;
    }
    if (!mouse && !elegir) return; // el dedo escribe (y desplaza) como siempre
    if (!mouse) {
      e.preventDefault();
      ancla.current = p;
      setSel(rangoEntre(p, p));
      marco.current?.setPointerCapture(e.pointerId);
    }
    gesto.current = { ancla: p, id: e.pointerId, mouse, movido: false };
  }
  function alMover(e: React.PointerEvent<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    // Cerca del borde, la hoja se desplaza sola.
    const m = marco.current;
    if (m) {
      const caja = m.getBoundingClientRect();
      const borde = 28;
      // Lo visible de verdad: la barra de navegación de abajo (y la cabecera
      // fija de arriba) tapan parte de la hoja en el teléfono.
      const nav = document.querySelector(".nx-bottomnav")?.getBoundingClientRect();
      const abajo = Math.min(caja.bottom, nav && nav.height ? nav.top : innerHeight);
      const arriba = Math.max(caja.top, 0);
      if (e.clientY > abajo - borde) {
        // Si la hoja ya no baja más, baja la página.
        if (m.scrollTop + m.clientHeight < m.scrollHeight - 1) m.scrollTop += 14;
        else document.body.scrollTop += 14;
      } else if (e.clientY < arriba + borde) m.scrollTop -= 14;
      if (e.clientX > caja.right - borde) m.scrollLeft += 14;
      else if (e.clientX < caja.left + 40 + borde) m.scrollLeft -= 14;
    }
    const q = celdaEn(e.clientX, e.clientY);
    if (!q || (!g.movido && q.c === g.ancla.c && q.r === g.ancla.r)) return;
    if (!g.movido && g.mouse) {
      salirDeCelda();
      marco.current?.focus({ preventScroll: true });
    }
    g.movido = true;
    ancla.current = g.ancla;
    setSel(rangoEntre(g.ancla, q));
  }
  const alSoltar = () => {
    gesto.current = null;
  };

  // ── Teclado y portapapeles con un rango elegido (sin celda escribiéndose) ──
  function textoDeRango(g: Rango) {
    const filas: string[][] = [];
    for (let r = g.r1; r <= g.r2; r++) {
      const f: string[] = [];
      for (let c = g.c1; c <= g.c2; c++) f.push(mostrar(calc.valor(c, r), formatoDe(b.celdas[clave(c, r)], b.estilos[clave(c, r)])));
      filas.push(f);
    }
    return aTsv(filas);
  }

  function insertarGrafica() {
    const usado = rangoUsado(b);
    if (!usado.filas) return;
    const rango = sel && !esUna(sel) ? nombreRango(sel) : `A1:${clave(Math.max(0, usado.columnas - 1), usado.filas - 1)}`;
    cambiar({ ...datos(), graficas: [...(b.graficas ?? []), { id: nuevoId(), titulo: b.titulo, forma: "barras", rango }] });
  }

  /** «Suma 120 · 3 números» de lo elegido, como la barra de estado de Excel. */
  const resumen = useMemo(() => {
    if (!sel || esUna(sel)) return "";
    let n = 0;
    let suma = 0;
    for (let r = sel.r1; r <= Math.min(sel.r2, b.filas - 1); r++)
      for (let c = sel.c1; c <= Math.min(sel.c2, b.columnas - 1); c++) {
        const v = calc.valor(c, r);
        if (typeof v === "number") {
          n++;
          suma += v;
        }
      }
    return n ? `Suma ${Number(suma.toPrecision(12)).toLocaleString("es-MX")}${n > 1 ? ` · Promedio ${Number((suma / n).toPrecision(12)).toLocaleString("es-MX")}` : ""}` : "";
  }, [sel, calc, b.filas, b.columnas]);

  const nombreSel = !objetivo
    ? "Toca una celda"
    : columnasEnteras && sel
      ? sel.c1 === sel.c2
        ? `Columna ${letra(sel.c1)}`
        : `Columnas ${letra(sel.c1)}–${letra(sel.c2)}`
      : filasEnteras && sel
        ? sel.r1 === sel.r2
          ? `Fila ${sel.r1 + 1}`
          : `Filas ${sel.r1 + 1}–${sel.r2 + 1}`
        : nombreRango(objetivo);

  const anchoDe = (c: number) => (tam?.eje === "columna" && tam.i === c ? tam.px : (b.anchos[c] ?? HOJA.anchoInicial));
  const altoDe = (r: number) => (tam?.eje === "fila" && tam.i === r ? tam.px : b.altos?.[String(r)]);
  const totalAncho = 40 + Array.from({ length: b.columnas }, (_, c) => anchoDe(c)).reduce((s, w) => s + w, 0);
  const negritas = !!objetivo && todasCon(b, objetivo, "b");
  const ajustado = !!objetivo && todasCon(b, objetivo, "w");

  return (
    <div className="hc hc-simple" ref={raiz} style={{ "--hc-z": zoom.zoom } as React.CSSProperties}>
      <input
        data-campo=""
        className="bd-tabla-titulo"
        value={b.titulo}
        maxLength={200}
        placeholder="Título de la hoja (opcional)"
        aria-label="Título de la hoja de cálculo"
        onChange={(e) => onCambio({ ...b, titulo: e.target.value })}
      />
      <div className="hc-cabecera bd-no-imprimir">
        <p className="hc-ayuda">
          Para calcular, empieza con <b>=</b>: <code>=A1+B1</code> · <code>=A1-B1</code> · <code>=A1*B1</code> · <code>=SUMA(A1:A5)</code>
        </p>
        <ControlZoom {...zoom} />
      </div>

      <div className="hc-formato bd-no-imprimir" role="toolbar" aria-label="Formato">
        <button
          type="button"
          className="hc-f hc-f-elegir"
          aria-pressed={elegir}
          title="El dedo elige celdas en vez de escribir"
          onClick={() => {
            salirDeCelda();
            setElegir((x) => !x);
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="4 3" />
            <path d="M8 12h8M12 8v8" />
          </svg>
          {elegir ? "Listo" : "Seleccionar"}
        </button>
        <span className="hc-f-sep" aria-hidden />
        <button type="button" className="hc-f hc-f-b" aria-pressed={negritas} aria-label="Negritas" title="Negritas (Ctrl+B)" disabled={!objetivo} {...sinRobarFoco} onClick={() => alternar("b")}>
          B
        </button>
        <button type="button" className="hc-f" aria-pressed={ajustado} title="Ajustar texto: el texto largo baja de renglón" disabled={!objetivo} {...sinRobarFoco} onClick={() => alternar("w")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 6h18M3 12h15a3 3 0 0 1 0 6h-4m0 0 2-2m-2 2 2 2M3 18h7" />
          </svg>
          Ajustar texto
        </button>
        <span className="hc-f-sep" aria-hidden />
        <span className="hc-f-grupo" role="group" aria-label="Ancho de columna">
          <span className="hc-f-etiqueta">Ancho</span>
          <button type="button" className="hc-f hc-f-paso" aria-label="Columna más angosta" disabled={!objetivo} {...sinRobarFoco} onClick={() => ancho(-24)}>
            −
          </button>
          <button type="button" className="hc-f hc-f-paso" aria-label="Columna más ancha" disabled={!objetivo} {...sinRobarFoco} onClick={() => ancho(24)}>
            +
          </button>
        </span>
        <span className="hc-f-grupo" role="group" aria-label="Alto de fila">
          <span className="hc-f-etiqueta">Alto</span>
          <button type="button" className="hc-f hc-f-paso" aria-label="Fila más baja" disabled={!objetivo} {...sinRobarFoco} onClick={() => alto(-8)}>
            −
          </button>
          <button type="button" className="hc-f hc-f-paso" aria-label="Fila más alta" disabled={!objetivo} {...sinRobarFoco} onClick={() => alto(12)}>
            +
          </button>
        </span>
      </div>
      {elegir && (
        <p className="hc-ayuda hc-ayuda-elegir bd-no-imprimir">
          Arrastra el dedo sobre las celdas para elegir un rango. Toca letras o números para elegir columnas o filas enteras. Pulsa «Listo» para volver a escribir.
        </p>
      )}

      {/* Barra de estado de alto fijo: mientras se escribe, = + − × ÷; si no, lo
          elegido, su suma y «Borrar». Nunca cambia de alto: si lo hiciera, la
          hoja se movería bajo el dedo (o el ratón) al tocar o elegir. */}
      <div className="hc-operadores hc-estado bd-no-imprimir" role="toolbar" aria-label={editando ? "Operaciones" : "Lo elegido"}>
        {editando ? (
          <>
            {OPERADORES.map((o) => (
              <button key={o.texto} type="button" className="hc-operador" aria-label={o.etiqueta} title={o.etiqueta} {...sinRobarFoco} onClick={() => meter(o.inserta)}>
                {o.texto}
              </button>
            ))}
            <span className="hc-operadores-celda">{editando.k}</span>
          </>
        ) : (
          <>
            <span className="hc-f-sel" aria-live="polite">
              {nombreSel}
              {resumen && <span className="hc-f-resumen"> · {resumen}</span>}
            </span>
            {sel && !esUna(sel) && (
              <button type="button" className="hc-operador hc-borrar" title="Borrar el contenido de lo elegido (Supr)" onClick={() => cambiar(limpiar(datos(), sel))}>
                Borrar
              </button>
            )}
          </>
        )}
      </div>

      <div className="hc-rejilla">
        <div
          className="hc-marco"
          ref={marco}
          tabIndex={-1}
          data-elegir={elegir || undefined}
          onPointerDown={alPresionar}
          onPointerMove={alMover}
          onPointerUp={alSoltar}
          onPointerCancel={alSoltar}
          onKeyDown={(e) => {
            if (e.target !== marco.current || !sel) return;
            if (e.key === "Delete" || e.key === "Backspace") {
              e.preventDefault();
              cambiar(limpiar(datos(), sel));
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
              e.preventDefault();
              alternar("b");
            } else if (e.key === "Escape") {
              setSel(null);
            }
          }}
          onCopy={(e) => {
            if (e.target !== marco.current || !sel) return;
            e.preventDefault();
            e.clipboardData.setData("text/plain", textoDeRango(sel));
          }}
          onPaste={(e) => {
            if (e.target !== marco.current || !sel) return;
            e.preventDefault();
            cambiar(pegar(datos(), { c: sel.c1, r: sel.r1 }, leerTsv(e.clipboardData.getData("text/plain"))));
          }}
        >
          <table className="hc-tabla" style={{ width: `calc(${totalAncho}px * var(--hc-z, 1))` }}>
            <colgroup>
              <col style={{ width: "calc(40px * var(--hc-z, 1))" }} />
              {Array.from({ length: b.columnas }, (_, c) => (
                <col key={c} style={{ width: `calc(${anchoDe(c)}px * var(--hc-z, 1))` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th className="hc-esquina">
                  <button
                    type="button"
                    className="hc-cabeza"
                    aria-label="Elegir toda la hoja"
                    onClick={() => {
                      salirDeCelda();
                      ancla.current = { c: 0, r: 0 };
                      setSel({ c1: 0, r1: 0, c2: b.columnas - 1, r2: b.filas - 1 });
                    }}
                  />
                </th>
                {Array.from({ length: b.columnas }, (_, c) => (
                  <th key={c} className="hc-col" data-elegida={(sel && c >= sel.c1 && c <= sel.c2) || undefined}>
                    <button type="button" className="hc-cabeza" aria-label={`Columna ${letra(c)}`} onClick={(e) => tocarCabecera("columna", c, e)}>
                      {letra(c)}
                    </button>
                    <span className="hc-borde-col" aria-hidden onPointerDown={(e) => arrastrarBorde(e, "columna", c)} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: b.filas }, (_, r) => {
                const h = altoDe(r);
                return (
                  <tr key={r} style={h ? ({ "--hc-alto": `${h}px` } as React.CSSProperties) : undefined}>
                    <th className="hc-fila" data-elegida={(sel && r >= sel.r1 && r <= sel.r2) || undefined}>
                      <button type="button" className="hc-cabeza" aria-label={`Fila ${r + 1}`} onClick={(e) => tocarCabecera("fila", r, e)}>
                        {r + 1}
                      </button>
                      <span className="hc-borde-fila" aria-hidden onPointerDown={(e) => arrastrarBorde(e, "fila", r)} />
                    </th>
                    {Array.from({ length: b.columnas }, (_, c) => {
                      const k = clave(c, r);
                      const v = calc.valor(c, r);
                      const e = b.estilos[k];
                      const enFoco = editando?.k === k;
                      const valor = enFoco ? editando.texto : mostrar(v, formatoDe(b.celdas[k], e));
                      const elegida = dentro(sel, c, r) && !(sel && esUna(sel) && enFoco);
                      const comun = {
                        className: "hc-celda",
                        "data-k": k,
                        value: valor,
                        maxLength: HOJA.celda,
                        "aria-label": `Celda ${k}`,
                        spellCheck: false,
                        autoCapitalize: "off",
                        autoCorrect: "off",
                        autoComplete: "off",
                        enterKeyHint: "next" as const,
                        readOnly: elegir,
                        tabIndex: elegir ? -1 : undefined,
                        onFocus: () => {
                          if (elegir) return;
                          setEditando({ k, texto: b.celdas[k] ?? "" });
                          ancla.current = { c, r };
                          setSel(rangoEntre({ c, r }, { c, r }));
                        },
                        onChange: (ev: React.ChangeEvent<Campo>) => setEditando({ k, texto: ev.target.value }),
                        onBlur: () => {
                          if (editando?.k === k) guardar(k, editando.texto);
                          setEditando((x) => (x?.k === k ? null : x));
                        },
                        onKeyDown: (ev: React.KeyboardEvent<Campo>) => {
                          if (ev.nativeEvent.isComposing) return;
                          if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "b") {
                            ev.preventDefault();
                            alternar("b");
                            return;
                          }
                          // En una celda con «ajustar texto», Alt+Enter hace un renglón nuevo.
                          if (ev.key === "Enter" && ev.altKey && e?.w) {
                            ev.preventDefault();
                            const el = ev.currentTarget;
                            el.setRangeText("\n", el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, "end");
                            setEditando({ k, texto: el.value });
                            return;
                          }
                          if (ev.key === "Enter" || ev.key === "ArrowDown" || ev.key === "ArrowUp") {
                            ev.preventDefault();
                            const abajo = ev.key !== "ArrowUp" && !(ev.key === "Enter" && ev.shiftKey);
                            const destino = r + (abajo ? 1 : -1);
                            if (destino < 0) return;
                            // Enter en la última fila abre otra, como una hoja sin fin.
                            if (destino >= b.filas) {
                              if (b.filas < HOJA.maxFilas) {
                                const h2 = editando ? pegar(datos(), { c, r }, [[normalizarFormula(editando.texto)]]) : datos();
                                cambiar({ ...h2, filas: Math.max(h2.filas, destino + 1) });
                                requestAnimationFrame(() => enfocar(c, destino));
                              }
                              return;
                            }
                            enfocar(c, destino);
                          } else if (ev.key === "Escape") {
                            setEditando({ k, texto: b.celdas[k] ?? "" });
                            ev.currentTarget.blur();
                          }
                        },
                        onPaste: (ev: React.ClipboardEvent<Campo>) => {
                          // Varias celdas copiadas de Excel o Sheets se reparten; una sola, normal.
                          const texto = ev.clipboardData.getData("text/plain");
                          if (!/[\t\n]/.test(texto.replace(/\r?\n$/, ""))) return;
                          ev.preventDefault();
                          setEditando(null);
                          cambiar(pegar(datos(), { c, r }, leerTsv(texto)));
                          ev.currentTarget.blur();
                        }
                      };
                      return (
                        <td
                          key={c}
                          data-k={k}
                          data-a={alineacionDe(v, e)}
                          data-b={e?.b || undefined}
                          data-w={e?.w || undefined}
                          data-sel={elegida || undefined}
                          data-error={esError(v) || undefined}
                          data-formula={esFormula(b.celdas[k] ?? "") || undefined}
                        >
                          {e?.w ? (
                            <>
                              {/* El texto invisible le da a la fila el alto que necesita. */}
                              <div className="hc-medida" aria-hidden>
                                {valor || " "}
                              </div>
                              <textarea {...comun} rows={1} />
                            </>
                          ) : (
                            <input {...comun} />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="hc-pie bd-no-imprimir">
        <button type="button" className="bd-mini" disabled={b.filas >= HOJA.maxFilas} onClick={() => cambiar({ ...datos(), filas: Math.min(HOJA.maxFilas, b.filas + 5) })}>
          + 5 filas
        </button>
        <button type="button" className="bd-mini" disabled={b.columnas >= HOJA.maxColumnas} onClick={() => cambiar({ ...datos(), columnas: b.columnas + 1 })}>
          + Columna
        </button>
        <button type="button" className="bd-mini" disabled={(b.graficas?.length ?? 0) >= MAX_GRAFICAS_HOJA || !Object.keys(b.celdas).length} onClick={insertarGrafica}>
          + Gráfica
        </button>
      </div>

      <GraficasDeHoja b={b} seleccion={sel && !esUna(sel) ? nombreRango(sel) : undefined} onCambio={(graficas) => cambiar({ ...datos(), graficas })} />

      {menu && (
        <MenuSurface anchor={menu.anchor} onClose={() => setMenu(null)} label={menu.eje === "fila" ? `Fila ${menu.i + 1}` : `Columna ${letra(menu.i)}`} align="start" width={240}>
          <div className="xr-menu bd-menu">
            {(menu.eje === "fila"
              ? ([
                  ["Insertar fila arriba", () => cambiar(insertarOBorrar(datos(), "fila", menu.i, 1)), b.filas >= HOJA.maxFilas, false],
                  ["Insertar fila abajo", () => cambiar(insertarOBorrar(datos(), "fila", menu.i + 1, 1)), b.filas >= HOJA.maxFilas, false],
                  ["Alto normal", () => cambiar(cambiarAlto(datos(), menu.i, menu.i, null)), !b.altos?.[String(menu.i)], false],
                  [`Borrar fila ${menu.i + 1}`, () => cambiar(insertarOBorrar(datos(), "fila", menu.i, -1)), b.filas <= 1, true]
                ] as [string, () => void, boolean, boolean][])
              : ([
                  ["Insertar columna a la izquierda", () => cambiar(insertarOBorrar(datos(), "columna", menu.i, 1)), b.columnas >= HOJA.maxColumnas, false],
                  ["Insertar columna a la derecha", () => cambiar(insertarOBorrar(datos(), "columna", menu.i + 1, 1)), b.columnas >= HOJA.maxColumnas, false],
                  ["Ancho normal", () => cambiar(cambiarAncho(datos(), menu.i, menu.i, HOJA.anchoInicial)), (b.anchos[menu.i] ?? HOJA.anchoInicial) === HOJA.anchoInicial, false],
                  [`Borrar columna ${letra(menu.i)}`, () => cambiar(insertarOBorrar(datos(), "columna", menu.i, -1)), b.columnas <= 1, true]
                ] as [string, () => void, boolean, boolean][])
            ).map(([etiqueta, accion, no, peligro]) => (
              <button
                key={etiqueta}
                type="button"
                role="menuitem"
                className={`xr-menu-item${peligro ? " bd-menu-peligro" : ""}`}
                disabled={no}
                onClick={() => {
                  setMenu(null);
                  setSel(null);
                  accion();
                }}
              >
                {etiqueta}
              </button>
            ))}
          </div>
        </MenuSurface>
      )}
    </div>
  );
}
