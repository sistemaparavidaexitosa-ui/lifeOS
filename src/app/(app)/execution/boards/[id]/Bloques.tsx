"use client";

// Los bloques de un board (D-215). Cada uno se edita en su sitio; el teclado
// se porta como en Notion: Enter abre el siguiente, Retroceso en vacío lo
// quita, flechas en los bordes saltan de bloque, y los atajos de Markdown
// («# », «- », «1. », «[] », «> », «---») convierten el bloque al escribirlos.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import MenuSurface from "@/components/MenuSurface";
import {
  bloqueVacio,
  nuevoId,
  numero,
  type Bloque,
  type FormaGrafica,
  type TipoBloque,
  type TipoCreable,
  type TipoTexto,
  NOMBRE_FORMA
} from "@/lib/domain/execution/board-bloques.ts";
import Grafica from "./Grafica";
import Pizarra from "./Pizarra";
import HojaCalculo from "./HojaCalculo";
import { useUrlImagen } from "./imagenes";

export interface Foco {
  id: string;
  donde: "inicio" | "final";
}

interface PropsBloque {
  bloque: Bloque;
  editable: boolean;
  foco: Foco | null;
  onFocoAplicado: () => void;
  onCambio: (b: Bloque) => void;
  /** Inserta `nuevo` justo después de este bloque y lo enfoca. */
  onNuevoDespues: (nuevo: Bloque) => void;
  /** Cambia el bloque por otro (otro tipo) y lo enfoca. */
  onReemplazar: (b: Bloque) => void;
  /** Quita este bloque y enfoca el anterior. */
  onQuitar: () => void;
  /** «/» en un bloque vacío: abrir el menú de bloques para convertirlo. */
  onSlash: (anchor: HTMLElement) => void;
  onIrA: (dir: -1 | 1) => void;
}

/** Enfoca el primer o el último campo editable del bloque y pone el cursor. */
function useAplicarFoco(raiz: React.RefObject<HTMLElement | null>, foco: Foco | null, alAplicar: () => void) {
  useLayoutEffect(() => {
    if (!foco || !raiz.current) return;
    const campos = raiz.current.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>("[data-campo]");
    const el = foco.donde === "final" ? campos[campos.length - 1] : campos[0];
    if (el) {
      el.focus({ preventScroll: false });
      const pos = foco.donde === "final" ? el.value.length : 0;
      try {
        el.setSelectionRange(pos, pos);
      } catch {
        /* algunos inputs no admiten selección */
      }
    }
    alAplicar();
  }, [foco, raiz, alAplicar]);
}

/** Alto del textarea = su contenido. */
function autoAlto(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "0px";
  el.style.height = `${el.scrollHeight}px`;
}

function AreaAuto(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { valor: string }) {
  const { valor, ...resto } = props;
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => autoAlto(ref.current), [valor]);
  // Al cambiar el ancho (girar el teléfono) el alto cambia.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let ancho = el.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (el.offsetWidth !== ancho) {
        ancho = el.offsetWidth;
        autoAlto(el);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <textarea ref={ref} rows={1} value={valor} {...resto} />;
}

const ATAJOS: { patron: RegExp; tipo: TipoCreable }[] = [
  { patron: /^#\s$/, tipo: "titulo" },
  { patron: /^##\s$/, tipo: "subtitulo" },
  { patron: /^[-*•]\s$/, tipo: "lista" },
  { patron: /^1[.)]\s$/, tipo: "numerada" },
  { patron: /^\[\s?\]\s$/, tipo: "tareas" },
  { patron: /^>\s$/, tipo: "cita" },
  { patron: /^(---|———|—-)$/, tipo: "separador" }
];

const PLACEHOLDER: Record<TipoTexto, string> = {
  texto: "Escribe, o «/» para insertar un bloque",
  titulo: "Título",
  subtitulo: "Subtítulo",
  cita: "Cita",
  aviso: "Algo que no se debe pasar por alto"
};

export function BloqueVista(p: PropsBloque) {
  const raiz = useRef<HTMLDivElement>(null);
  useAplicarFoco(raiz, p.foco, p.onFocoAplicado);
  const b = p.bloque;
  return (
    <div ref={raiz} className="bd-contenido">
      {b.tipo === "separador" ? (
        <hr className="bd-separador" />
      ) : b.tipo === "tabla" ? (
        <TablaBloque {...p} bloque={b} />
      ) : b.tipo === "grafica" ? (
        <GraficaBloque {...p} bloque={b} />
      ) : b.tipo === "imagen" ? (
        <ImagenBloque {...p} bloque={b} />
      ) : b.tipo === "pizarra" ? (
        <Pizarra bloque={b} editable={p.editable} onCambio={p.onCambio} />
      ) : b.tipo === "hoja" ? (
        <HojaCalculo bloque={b} editable={p.editable} onCambio={p.onCambio} />
      ) : b.tipo === "lista" || b.tipo === "numerada" || b.tipo === "tareas" ? (
        <ListaBloque {...p} bloque={b} />
      ) : (
        <TextoBloque {...p} bloque={b as Extract<Bloque, { tipo: TipoTexto }>} />
      )}
    </div>
  );
}

// ── Texto ────────────────────────────────────────────────────────────────────

function TextoBloque({ bloque: b, editable, onCambio, onReemplazar, onNuevoDespues, onQuitar, onSlash, onIrA }: PropsBloque & { bloque: Extract<Bloque, { tipo: TipoTexto }> }) {
  if (!editable) {
    if (!b.texto.trim()) return null;
    return <div className={`bd-t bd-t-${b.tipo} bd-t-lectura`}>{b.texto}</div>;
  }
  return (
    <div className={b.tipo === "aviso" ? "bd-aviso-caja" : undefined}>
      {b.tipo === "aviso" && <span className="bd-aviso-icono" aria-hidden>💡</span>}
      <AreaAuto
        data-campo=""
        className={`bd-t bd-t-${b.tipo}`}
        valor={b.texto}
        placeholder={PLACEHOLDER[b.tipo]}
        aria-label={b.tipo === "texto" ? "Texto" : b.tipo}
        maxLength={10000}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "/" && !b.texto) {
            onSlash(e.currentTarget);
            return;
          }
          if (b.tipo === "texto" || !b.texto) {
            const atajo = ATAJOS.find((a) => a.patron.test(v));
            if (atajo) {
              const nuevo = bloqueVacio(atajo.tipo, b.id);
              onReemplazar(nuevo);
              if (atajo.tipo === "separador") onNuevoDespues(bloqueVacio("texto"));
              return;
            }
          }
          onCambio({ ...b, texto: v });
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const el = e.currentTarget;
          const colapsada = el.selectionStart === el.selectionEnd;
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            const corte = el.selectionStart;
            const antes = b.texto.slice(0, corte);
            const despues = b.texto.slice(el.selectionEnd);
            onCambio({ ...b, texto: antes });
            onNuevoDespues({ id: nuevoId(), tipo: "texto", texto: despues });
          } else if (e.key === "Backspace" && colapsada && el.selectionStart === 0) {
            if (!b.texto) {
              e.preventDefault();
              onQuitar();
            } else if (b.tipo !== "texto") {
              e.preventDefault();
              onReemplazar({ ...b, tipo: "texto" });
            }
          } else if (e.key === "ArrowUp" && colapsada && el.selectionStart === 0) {
            e.preventDefault();
            onIrA(-1);
          } else if (e.key === "ArrowDown" && colapsada && el.selectionStart === el.value.length) {
            e.preventDefault();
            onIrA(1);
          }
        }}
      />
    </div>
  );
}

// ── Listas y casillas ────────────────────────────────────────────────────────

type BloqueLista = Extract<Bloque, { tipo: "lista" | "numerada" | "tareas" }>;

function textos(b: BloqueLista): string[] {
  return b.tipo === "tareas" ? b.items.map((i) => i.texto) : b.items;
}

function conTextos(b: BloqueLista, t: string[], hechos?: boolean[]): BloqueLista {
  if (b.tipo === "tareas") {
    const previos = b.items.map((i) => i.hecho);
    return { ...b, items: t.map((texto, i) => ({ texto, hecho: (hechos ?? previos)[i] ?? false })) };
  }
  return { ...b, items: t };
}

function ListaBloque({ bloque: b, editable, onCambio, onReemplazar, onNuevoDespues, onIrA }: PropsBloque & { bloque: BloqueLista }) {
  const lista = useRef<HTMLOListElement & HTMLUListElement>(null);
  const [focoItem, setFocoItem] = useState<{ i: number; pos: number | "fin" } | null>(null);
  const items = textos(b);

  useLayoutEffect(() => {
    if (!focoItem || !lista.current) return;
    const el = lista.current.querySelectorAll<HTMLTextAreaElement>("[data-campo]")[focoItem.i];
    if (el) {
      el.focus();
      const pos = focoItem.pos === "fin" ? el.value.length : focoItem.pos;
      el.setSelectionRange(pos, pos);
    }
    setFocoItem(null);
  }, [focoItem]);

  const Etiqueta = b.tipo === "numerada" ? "ol" : "ul";
  const hechos = b.tipo === "tareas" ? b.items.map((i) => i.hecho) : [];

  return (
    <Etiqueta ref={lista} className={`bd-lista bd-lista-${b.tipo}`}>
      {items.map((texto, i) => {
        const hecho = hechos[i] ?? false;
        if (!editable && !texto.trim()) return null;
        return (
          <li key={i} className="bd-item" data-hecho={hecho || undefined}>
            {b.tipo === "tareas" && (
              <input
                type="checkbox"
                className="bd-casilla"
                checked={hecho}
                disabled={!editable}
                aria-label={texto || "Casilla"}
                onChange={(e) => {
                  const h = [...hechos];
                  h[i] = e.target.checked;
                  onCambio(conTextos(b, items, h));
                }}
              />
            )}
            {editable ? (
              <AreaAuto
                data-campo=""
                className="bd-item-texto"
                valor={texto}
                placeholder={b.tipo === "tareas" ? "Pendiente" : "Elemento"}
                maxLength={2000}
                onChange={(e) => {
                  const t = [...items];
                  t[i] = e.target.value.replace(/\n/g, " ");
                  onCambio(conTextos(b, t));
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  const el = e.currentTarget;
                  const colapsada = el.selectionStart === el.selectionEnd;
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (!texto) {
                      // Enter en un elemento vacío: se sale de la lista.
                      const t = items.filter((_, k) => k !== i);
                      const h = hechos.filter((_, k) => k !== i);
                      if (!t.length) onReemplazar({ id: b.id, tipo: "texto", texto: "" });
                      else {
                        onCambio(conTextos(b, t, h));
                        onNuevoDespues(bloqueVacio("texto"));
                      }
                      return;
                    }
                    const corte = el.selectionStart;
                    const t = [...items.slice(0, i), texto.slice(0, corte), texto.slice(el.selectionEnd), ...items.slice(i + 1)];
                    const h = [...hechos.slice(0, i + 1), false, ...hechos.slice(i + 1)];
                    onCambio(conTextos(b, t, h));
                    setFocoItem({ i: i + 1, pos: 0 });
                  } else if (e.key === "Backspace" && colapsada && el.selectionStart === 0) {
                    if (!texto) {
                      e.preventDefault();
                      if (items.length === 1) {
                        onReemplazar({ id: b.id, tipo: "texto", texto: "" });
                        return;
                      }
                      onCambio(conTextos(b, items.filter((_, k) => k !== i), hechos.filter((_, k) => k !== i)));
                      if (i > 0) setFocoItem({ i: i - 1, pos: "fin" });
                      else onIrA(-1);
                    } else if (i > 0) {
                      // Unir con el anterior, como en cualquier editor.
                      e.preventDefault();
                      const previo = items[i - 1] ?? "";
                      const t = [...items.slice(0, i - 1), previo + texto, ...items.slice(i + 1)];
                      onCambio(conTextos(b, t, hechos.filter((_, k) => k !== i)));
                      setFocoItem({ i: i - 1, pos: previo.length });
                    }
                  } else if (e.key === "ArrowUp" && colapsada && el.selectionStart === 0) {
                    e.preventDefault();
                    if (i > 0) setFocoItem({ i: i - 1, pos: "fin" });
                    else onIrA(-1);
                  } else if (e.key === "ArrowDown" && colapsada && el.selectionStart === el.value.length) {
                    e.preventDefault();
                    if (i < items.length - 1) setFocoItem({ i: i + 1, pos: 0 });
                    else onIrA(1);
                  }
                }}
              />
            ) : (
              <span className="bd-item-texto">{texto}</span>
            )}
          </li>
        );
      })}
    </Etiqueta>
  );
}

// ── Tabla ────────────────────────────────────────────────────────────────────

function TablaBloque({ bloque: b, editable, onCambio }: PropsBloque & { bloque: Extract<Bloque, { tipo: "tabla" }> }) {
  return (
    <div className="bd-tabla-bloque">
      {editable ? (
        <input
          data-campo=""
          className="bd-tabla-titulo"
          value={b.titulo}
          maxLength={200}
          placeholder="Título de la tabla (opcional)"
          aria-label="Título de la tabla"
          onChange={(e) => onCambio({ ...b, titulo: e.target.value })}
        />
      ) : (
        b.titulo && <div className="bd-tabla-titulo">{b.titulo}</div>
      )}
      <TablaEditor columnas={b.columnas} filas={b.filas} editable={editable} onCambio={(columnas, filas) => onCambio({ ...b, columnas, filas })} />
    </div>
  );
}

export function TablaEditor({
  columnas,
  filas,
  editable,
  etiquetaPrimera,
  onCambio
}: {
  columnas: string[];
  filas: string[][];
  editable: boolean;
  /** En una gráfica la primera columna son las etiquetas: se marca. */
  etiquetaPrimera?: boolean;
  onCambio: (columnas: string[], filas: string[][]) => void;
}) {
  const marco = useRef<HTMLDivElement>(null);
  const [menuCol, setMenuCol] = useState<{ anchor: HTMLElement; c: number } | null>(null);
  const [focoCelda, setFocoCelda] = useState<{ f: number; c: number } | null>(null);

  useLayoutEffect(() => {
    if (!focoCelda || !marco.current) return;
    marco.current.querySelector<HTMLElement>(`[data-celda="${focoCelda.f}-${focoCelda.c}"]`)?.focus();
    setFocoCelda(null);
  }, [focoCelda]);

  const celda = (f: number, c: number, v: string) => onCambio(columnas, filas.map((fila, i) => (i === f ? fila.map((x, j) => (j === c ? v : x)) : fila)));
  const anadirFila = (en = filas.length) => onCambio(columnas, [...filas.slice(0, en), columnas.map(() => ""), ...filas.slice(en)]);
  const insertarColumna = (en: number) =>
    onCambio(
      [...columnas.slice(0, en), `Columna ${columnas.length + 1}`, ...columnas.slice(en)],
      filas.map((f) => [...f.slice(0, en), "", ...f.slice(en)])
    );
  const moverColumna = (c: number, d: -1 | 1) => {
    const j = c + d;
    if (j < 0 || j >= columnas.length) return;
    const swap = <T,>(a: T[]) => {
      const x = [...a];
      [x[c], x[j]] = [x[j] as T, x[c] as T];
      return x;
    };
    onCambio(swap(columnas), filas.map(swap));
  };

  return (
    <div className="bd-tabla-marco" ref={marco}>
      <table className="bd-tabla">
        <thead>
          <tr>
            {columnas.map((col, c) => (
              <th key={c} data-etiqueta={etiquetaPrimera && c === 0 ? "" : undefined}>
                {editable ? (
                  <div className="bd-th">
                    <input
                      value={col}
                      maxLength={200}
                      aria-label={`Encabezado de la columna ${c + 1}`}
                      onChange={(e) => onCambio(columnas.map((x, j) => (j === c ? e.target.value : x)), filas)}
                    />
                    <button type="button" className="bd-th-menu bd-no-imprimir" aria-label={`Opciones de la columna ${col || c + 1}`} onClick={(e) => setMenuCol({ anchor: e.currentTarget, c })}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </button>
                  </div>
                ) : (
                  col
                )}
              </th>
            ))}
            {editable && <th className="bd-col-acciones bd-no-imprimir" aria-hidden />}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, f) => (
            <tr key={f}>
              {fila.map((v, c) => (
                <td key={c} data-num={numero(v) !== null || undefined}>
                  {editable ? (
                    <AreaAuto
                      data-celda={`${f}-${c}`}
                      valor={v}
                      maxLength={2000}
                      aria-label={`${columnas[c] || `Columna ${c + 1}`}, fila ${f + 1}`}
                      onChange={(e) => celda(f, c, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          if (f === filas.length - 1) anadirFila();
                          setFocoCelda({ f: f + 1, c });
                        }
                      }}
                    />
                  ) : (
                    v
                  )}
                </td>
              ))}
              {editable && (
                <td className="bd-col-acciones bd-no-imprimir">
                  <button
                    type="button"
                    className="bd-quitar-fila"
                    aria-label={`Quitar la fila ${f + 1}`}
                    onClick={() => onCambio(columnas, filas.filter((_, i) => i !== f))}
                  >
                    ×
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {editable && (
        <div className="bd-tabla-acciones bd-no-imprimir">
          <button type="button" className="bd-mini" onClick={() => { anadirFila(); setFocoCelda({ f: filas.length, c: 0 }); }}>
            + Fila
          </button>
          <button type="button" className="bd-mini" disabled={columnas.length >= 30} onClick={() => insertarColumna(columnas.length)}>
            + Columna
          </button>
        </div>
      )}
      {menuCol && (
        <MenuSurface anchor={menuCol.anchor} onClose={() => setMenuCol(null)} label="Opciones de la columna" align="start" width={220}>
          <div className="xr-menu bd-menu">
            {(
              [
                ["Insertar a la izquierda", () => insertarColumna(menuCol.c), columnas.length >= 30],
                ["Insertar a la derecha", () => insertarColumna(menuCol.c + 1), columnas.length >= 30],
                ["Mover a la izquierda", () => moverColumna(menuCol.c, -1), menuCol.c === 0],
                ["Mover a la derecha", () => moverColumna(menuCol.c, 1), menuCol.c === columnas.length - 1]
              ] as [string, () => void, boolean][]
            ).map(([etiqueta, accion, deshabilitado]) => (
              <button
                key={etiqueta}
                type="button"
                role="menuitem"
                className="xr-menu-item"
                disabled={deshabilitado}
                onClick={() => {
                  setMenuCol(null);
                  accion();
                }}
              >
                {etiqueta}
              </button>
            ))}
            <div className="bd-menu-sep" role="separator" />
            <button
              type="button"
              role="menuitem"
              className="xr-menu-item bd-menu-peligro"
              disabled={columnas.length <= (etiquetaPrimera ? 2 : 1)}
              onClick={() => {
                const c = menuCol.c;
                setMenuCol(null);
                onCambio(columnas.filter((_, j) => j !== c), filas.map((f) => f.filter((_, j) => j !== c)));
              }}
            >
              Eliminar columna
            </button>
          </div>
        </MenuSurface>
      )}
    </div>
  );
}

// ── Gráfica ──────────────────────────────────────────────────────────────────

const FORMAS: FormaGrafica[] = ["barras", "lineas", "area", "pastel"];

function GraficaBloque({ bloque: b, editable, onCambio }: PropsBloque & { bloque: Extract<Bloque, { tipo: "grafica" }> }) {
  const [verDatos, setVerDatos] = useState(false);
  return (
    <figure className="bd-grafica">
      {editable ? (
        <input
          data-campo=""
          className="bd-tabla-titulo"
          value={b.titulo}
          maxLength={200}
          placeholder="Título de la gráfica"
          aria-label="Título de la gráfica"
          onChange={(e) => onCambio({ ...b, titulo: e.target.value })}
        />
      ) : (
        b.titulo && <figcaption className="bd-tabla-titulo">{b.titulo}</figcaption>
      )}
      {editable && (
        <div className="bd-grafica-barra bd-no-imprimir">
          <div className="bd-segmentos" role="radiogroup" aria-label="Tipo de gráfica">
            {FORMAS.map((f) => (
              <button key={f} type="button" role="radio" aria-checked={b.forma === f} className="bd-segmento" onClick={() => onCambio({ ...b, forma: f })}>
                {NOMBRE_FORMA[f]}
              </button>
            ))}
          </div>
          <button type="button" className="bd-mini" aria-expanded={verDatos} onClick={() => setVerDatos((v) => !v)}>
            {verDatos ? "Ocultar datos" : "Editar datos"}
          </button>
        </div>
      )}
      <Grafica forma={b.forma} columnas={b.columnas} filas={b.filas} titulo={b.titulo} />
      {editable && verDatos && (
        <div className="bd-grafica-datos bd-no-imprimir">
          <p className="bd-ayuda">La primera columna son las etiquetas; cada columna más es una serie de números.</p>
          <TablaEditor columnas={b.columnas} filas={b.filas} editable etiquetaPrimera onCambio={(columnas, filas) => onCambio({ ...b, columnas, filas })} />
        </div>
      )}
    </figure>
  );
}

// ── Imagen ───────────────────────────────────────────────────────────────────

/**
 * Una foto en la página. El tamaño se ajusta arrastrando la esquina (o con
 * los atajos 25/50/75/100 %): el ancho es un % de la página, así que se ve
 * igual de grande en el teléfono, en la PC y en el PDF.
 */
function ImagenBloque({ bloque: b, editable, onCambio }: PropsBloque & { bloque: Extract<Bloque, { tipo: "imagen" }> }) {
  const url = useUrlImagen(b.ruta);
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState<number | null>(null);
  const gesto = useRef<{ x0: number; ancho0: number; total: number; lado: 1 | -1 } | null>(null);
  const visible = ancho ?? b.ancho;

  const empezar = (lado: 1 | -1) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const total = caja.current?.clientWidth ?? 1;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    gesto.current = { x0: e.clientX, ancho0: b.ancho, total, lado };
  };
  const mover = (e: React.PointerEvent) => {
    const g = gesto.current;
    if (!g) return;
    // La imagen va centrada: cada lado crece la mitad de lo que se arrastra.
    const delta = ((e.clientX - g.x0) * 2 * g.lado * 100) / g.total;
    setAncho(Math.round(Math.min(100, Math.max(15, g.ancho0 + delta))));
  };
  const soltar = () => {
    if (!gesto.current) return;
    gesto.current = null;
    if (ancho !== null && ancho !== b.ancho) onCambio({ ...b, ancho });
    setAncho(null);
  };

  return (
    <figure className="bd-imagen" ref={caja}>
      <div className="bd-imagen-marco" style={{ width: `${visible}%` }} data-arrastrando={ancho !== null || undefined}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- URL firmada de un bucket privado: next/image no la puede optimizar
          <img src={url} alt={b.pie || "Imagen"} style={{ aspectRatio: String(b.proporcion) }} draggable={false} />
        ) : (
          <span className="bd-imagen-cargando" style={{ aspectRatio: String(b.proporcion) }} aria-label="Cargando imagen" />
        )}
        {editable && (
          <>
            <span className="bd-imagen-tirador bd-no-imprimir" data-lado="izq" onPointerDown={empezar(-1)} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} aria-hidden />
            <span className="bd-imagen-tirador bd-no-imprimir" data-lado="der" onPointerDown={empezar(1)} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} aria-hidden />
            {ancho !== null && <span className="bd-imagen-medida">{ancho} %</span>}
          </>
        )}
      </div>
      {editable && (
        <div className="bd-imagen-tamanos bd-no-imprimir" role="radiogroup" aria-label="Tamaño de la imagen">
          {[25, 50, 75, 100].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={b.ancho === n} className="bd-segmento" onClick={() => onCambio({ ...b, ancho: n })}>
              {n} %
            </button>
          ))}
        </div>
      )}
      {editable ? (
        <input
          data-campo=""
          className="bd-imagen-pie"
          value={b.pie}
          maxLength={200}
          placeholder="Pie de foto (opcional)"
          aria-label="Pie de foto"
          onChange={(e) => onCambio({ ...b, pie: e.target.value })}
        />
      ) : (
        b.pie && <figcaption className="bd-imagen-pie">{b.pie}</figcaption>
      )}
    </figure>
  );
}

// ── Iconos del menú ──────────────────────────────────────────────────────────

export function IconoTipo({ tipo }: { tipo: TipoBloque }) {
  const p = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (tipo) {
    case "texto":
      return <svg {...p}><path d="M5 7h14M5 12h14M5 17h9" /></svg>;
    case "titulo":
      return <svg {...p}><path d="M5 5v14M15 5v14M5 12h10M19 10l2-1v10" /></svg>;
    case "subtitulo":
      return <svg {...p}><path d="M5 6v12M13 6v12M5 12h8M17 11.5a2 2 0 1 1 3.4 1.4L17 17h4" /></svg>;
    case "lista":
      return <svg {...p}><circle cx="5" cy="7" r="1" fill="currentColor" /><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="5" cy="17" r="1" fill="currentColor" /><path d="M9 7h11M9 12h11M9 17h11" /></svg>;
    case "numerada":
      return <svg {...p}><path d="M4 6h1.5v4M4 10h3M4 14.5a1.5 1.5 0 1 1 2.5 1.1L4 18h3M10 7h10M10 12h10M10 17h10" /></svg>;
    case "tareas":
      return <svg {...p}><rect x="3.5" y="4.5" width="6" height="6" rx="1.5" /><path d="M5 7.5l1.2 1.2L8.3 6.5M13 7.5h7.5" /><rect x="3.5" y="13.5" width="6" height="6" rx="1.5" /><path d="M13 16.5h7.5" /></svg>;
    case "tabla":
      return <svg {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 9.5h17M3.5 14.5h17M10 4.5v15" /></svg>;
    case "grafica":
      return <svg {...p}><path d="M4 20h16" /><path d="M7 16v-5M12 16V7M17 16v-8" /></svg>;
    case "cita":
      return <svg {...p}><path d="M5 5v14M9 8h10M9 12h10M9 16h6" /></svg>;
    case "aviso":
      return <svg {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="M8 10h8M8 14h5" /></svg>;
    case "separador":
      return <svg {...p}><path d="M4 12h16" /></svg>;
    case "imagen":
      return <svg {...p}><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M20.5 16l-5-5-8 8" /></svg>;
    case "hoja":
      return <svg {...p}><rect x="3.5" y="4" width="17" height="16" rx="2" /><path d="M3.5 9h17M3.5 14.5h17M9 4v16" /></svg>;
    case "pizarra":
      return <svg {...p}><rect x="3" y="4" width="7" height="5" rx="1.2" /><rect x="14" y="15" width="7" height="5" rx="1.2" /><path d="M10 6.5h3.5a2 2 0 0 1 2 2V15" /><path d="M13.5 13l2 2 2-2" /></svg>;
  }
}
