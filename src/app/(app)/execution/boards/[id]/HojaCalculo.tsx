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
  type DatosHoja,
  type Eje,
  type GraficaHoja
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
                <tr key={r}>
                  {Array.from({ length: columnas }, (_, c) => {
                    const k = clave(c, r);
                    const v = calc.valor(c, r);
                    const e = b.estilos[k];
                    return (
                      <td key={c} data-a={alineacionDe(v, e)} data-b={e?.b || undefined} data-error={esError(v) || undefined} style={{ minWidth: Math.min(b.anchos[c] ?? HOJA.anchoInicial, 200) }}>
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

// ── Editable (D-219: la versión simple) ──────────────────────────────────────
//
// Cada celda es un campo de texto normal: se toca y se escribe, nada más.
// La versión anterior imitaba la selección de Excel (celda activa, rangos,
// tirador, barra de fórmulas) y en el teléfono se trababa. Esta deja todo lo
// táctil al navegador. Enfocada, la celda muestra lo escrito («=A1*B1»);
// fuera de foco, el resultado. Se guarda al salir de la celda (no en cada
// tecla). Para operar sin buscar símbolos en el teclado del teléfono, una
// barrita con = + − × ÷ aparece mientras se escribe.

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

function HojaEditable({ b, calc, onCambio }: { b: BloqueHoja; calc: ReturnType<typeof calcular>; onCambio: (b: Bloque) => void }) {
  /** La celda que se está escribiendo y su texto (aún sin guardar). */
  const [editando, setEditando] = useState<{ k: string; texto: string } | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; eje: Eje; i: number } | null>(null);
  const marco = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const zoom = useZoomHoja(raiz, marco);

  const datos = (): DatosHoja => ({ columnas: b.columnas, filas: b.filas, celdas: b.celdas, estilos: b.estilos, anchos: b.anchos, graficas: b.graficas });
  const cambiar = (h: DatosHoja) => onCambio({ ...b, ...h });

  function guardar(k: string, texto: string) {
    const actual = b.celdas[k] ?? "";
    const limpio = normalizarFormula(texto.slice(0, HOJA.celda));
    if (limpio === actual || (!limpio.trim() && !actual)) return;
    const p = leerClave(k)!;
    cambiar(pegar(datos(), p, [[limpio]]));
  }

  function enfocar(c: number, r: number) {
    marco.current?.querySelector<HTMLInputElement>(`input[data-k="${clave(c, r)}"]`)?.focus();
  }

  /** Mete texto donde está el cursor de la celda que se escribe (la barrita de operadores). */
  function meter(texto: string) {
    if (!editando) return;
    const el = marco.current?.querySelector<HTMLInputElement>(`input[data-k="${editando.k}"]`);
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

  function insertarGrafica() {
    const usado = rangoUsado(b);
    if (!usado.filas) return;
    const rango = `A1:${clave(Math.max(0, usado.columnas - 1), usado.filas - 1)}`;
    cambiar({ ...datos(), graficas: [...(b.graficas ?? []), { id: nuevoId(), titulo: b.titulo, forma: "barras", rango }] });
  }

  const totalAncho = 40 + Array.from({ length: b.columnas }, (_, c) => b.anchos[c] ?? HOJA.anchoInicial).reduce((s, w) => s + w, 0);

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

      {editando && (
        <div className="hc-operadores bd-no-imprimir" role="toolbar" aria-label="Operaciones">
          {OPERADORES.map((o) => (
            <button
              key={o.texto}
              type="button"
              className="hc-operador"
              aria-label={o.etiqueta}
              title={o.etiqueta}
              // Sin robarle el foco a la celda (si no, se cerraría el teclado).
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => meter(o.inserta)}
            >
              {o.texto}
            </button>
          ))}
          <span className="hc-operadores-celda">{editando.k}</span>
        </div>
      )}

      <div className="hc-rejilla">
        <div className="hc-marco" ref={marco}>
          <table className="hc-tabla" style={{ width: `calc(${totalAncho}px * var(--hc-z, 1))` }}>
            <colgroup>
              <col style={{ width: "calc(40px * var(--hc-z, 1))" }} />
              {Array.from({ length: b.columnas }, (_, c) => (
                <col key={c} style={{ width: `calc(${b.anchos[c] ?? HOJA.anchoInicial}px * var(--hc-z, 1))` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th className="hc-esquina" aria-hidden />
                {Array.from({ length: b.columnas }, (_, c) => (
                  <th key={c} className="hc-col">
                    <button type="button" className="hc-cabeza" aria-label={`Opciones de la columna ${letra(c)}`} onClick={(e) => setMenu({ anchor: e.currentTarget, eje: "columna", i: c })}>
                      {letra(c)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: b.filas }, (_, r) => (
                <tr key={r}>
                  <th className="hc-fila">
                    <button type="button" className="hc-cabeza" aria-label={`Opciones de la fila ${r + 1}`} onClick={(e) => setMenu({ anchor: e.currentTarget, eje: "fila", i: r })}>
                      {r + 1}
                    </button>
                  </th>
                  {Array.from({ length: b.columnas }, (_, c) => {
                    const k = clave(c, r);
                    const v = calc.valor(c, r);
                    const e = b.estilos[k];
                    const enFoco = editando?.k === k;
                    return (
                      <td key={c} data-a={alineacionDe(v, e)} data-b={e?.b || undefined} data-error={esError(v) || undefined} data-formula={esFormula(b.celdas[k] ?? "") || undefined}>
                        <input
                          className="hc-celda"
                          data-k={k}
                          value={enFoco ? editando.texto : mostrar(v, formatoDe(b.celdas[k], e))}
                          maxLength={HOJA.celda}
                          aria-label={`Celda ${k}`}
                          spellCheck={false}
                          autoCapitalize="off"
                          autoCorrect="off"
                          autoComplete="off"
                          enterKeyHint="next"
                          onFocus={() => setEditando({ k, texto: b.celdas[k] ?? "" })}
                          onChange={(ev) => setEditando({ k, texto: ev.target.value })}
                          onBlur={() => {
                            if (editando?.k === k) guardar(k, editando.texto);
                            setEditando((x) => (x?.k === k ? null : x));
                          }}
                          onKeyDown={(ev) => {
                            if (ev.nativeEvent.isComposing) return;
                            if (ev.key === "Enter" || ev.key === "ArrowDown" || ev.key === "ArrowUp") {
                              ev.preventDefault();
                              const abajo = ev.key !== "ArrowUp" && !(ev.key === "Enter" && ev.shiftKey);
                              const destino = r + (abajo ? 1 : -1);
                              if (destino < 0) return;
                              // Enter en la última fila abre otra, como una hoja sin fin.
                              if (destino >= b.filas) {
                                if (editando) guardar(k, editando.texto);
                                if (b.filas < HOJA.maxFilas) {
                                  const h = editando ? pegar(datos(), { c, r }, [[normalizarFormula(editando.texto)]]) : datos();
                                  cambiar({ ...h, filas: Math.max(h.filas, destino + 1) });
                                  requestAnimationFrame(() => enfocar(c, destino));
                                }
                                return;
                              }
                              enfocar(c, destino);
                            } else if (ev.key === "Escape") {
                              setEditando({ k, texto: b.celdas[k] ?? "" });
                              (ev.target as HTMLInputElement).blur();
                            }
                          }}
                          onPaste={(ev) => {
                            // Varias celdas copiadas de Excel o Sheets se reparten; una sola, normal.
                            const texto = ev.clipboardData.getData("text/plain");
                            if (!/[\t\n]/.test(texto.replace(/\r?\n$/, ""))) return;
                            ev.preventDefault();
                            setEditando(null);
                            cambiar(pegar(datos(), { c, r }, leerTsv(texto)));
                            (ev.target as HTMLInputElement).blur();
                          }}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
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

      <GraficasDeHoja b={b} onCambio={(graficas) => cambiar({ ...datos(), graficas })} />

      {menu && (
        <MenuSurface anchor={menu.anchor} onClose={() => setMenu(null)} label={menu.eje === "fila" ? `Fila ${menu.i + 1}` : `Columna ${letra(menu.i)}`} align="start" width={240}>
          <div className="xr-menu bd-menu">
            {(menu.eje === "fila"
              ? ([
                  ["Insertar fila arriba", () => cambiar(insertarOBorrar(datos(), "fila", menu.i, 1)), b.filas >= HOJA.maxFilas, false],
                  ["Insertar fila abajo", () => cambiar(insertarOBorrar(datos(), "fila", menu.i + 1, 1)), b.filas >= HOJA.maxFilas, false],
                  [`Borrar fila ${menu.i + 1}`, () => cambiar(insertarOBorrar(datos(), "fila", menu.i, -1)), b.filas <= 1, true]
                ] as [string, () => void, boolean, boolean][])
              : ([
                  ["Insertar columna a la izquierda", () => cambiar(insertarOBorrar(datos(), "columna", menu.i, 1)), b.columnas >= HOJA.maxColumnas, false],
                  ["Insertar columna a la derecha", () => cambiar(insertarOBorrar(datos(), "columna", menu.i + 1, 1)), b.columnas >= HOJA.maxColumnas, false],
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
