"use client";

// La pizarra de un board (D-216): un lienzo libre dentro de la página, como
// una pizarra o una página de OneNote. Cajas, notas, textos e imágenes que se
// arrastran a cualquier sitio y flechas que los unen y los siguen al moverse.
//
// Coordenadas LÓGICAS: la pizarra mide ANCHO_PIZARRA de ancho en cualquier
// pantalla y se pinta escalada (zoom). Así un diagrama hecho en la PC se ve
// igual en el teléfono, solo más chico; los botones ± y el pellizco acercan.
//
// Mientras se arrastra o se cambia el tamaño, el cambio vive aquí (borrador)
// y se entrega al board al soltar: un guardado por gesto, no uno por píxel.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ALTO_PIZARRA,
  ANCHO_PIZARRA,
  COLORES_ELEMENTO,
  elementoNuevo,
  extremosDeFlecha,
  limitar,
  nuevoId,
  type Bloque,
  type ColorElemento,
  type Elemento,
  type Flecha,
  type FormaElemento
} from "@/lib/domain/execution/board-bloques.ts";
import { aviso } from "../../ui/avisos";
import { useImagenes, useUrlImagen } from "./imagenes";

type BloquePizarra = Extract<Bloque, { tipo: "pizarra" }>;
type Seleccion = { tipo: "elemento" | "flecha"; id: string } | null;

const ZOOM = { min: 0.25, max: 3 } as const;
const UMBRAL = 4; // px de pantalla antes de que un toque sea arrastre

const NOMBRE_FORMA: Partial<Record<FormaElemento, string>> = {
  caja: "Caja",
  redonda: "Redondeada",
  elipse: "Óvalo",
  rombo: "Rombo",
  nota: "Nota",
  texto: "Texto"
};
const NOMBRE_COLOR: Record<ColorElemento, string> = {
  neutro: "Neutro",
  amarillo: "Amarillo",
  verde: "Verde",
  azul: "Azul",
  rosa: "Rosa",
  morado: "Morado",
  naranja: "Naranja"
};

export default function Pizarra({
  bloque: b,
  editable,
  onCambio
}: {
  bloque: BloquePizarra;
  editable: boolean;
  onCambio: (b: BloquePizarra) => void;
}) {
  const marco = useRef<HTMLDivElement>(null);
  // Un id de punta por instancia: la copia de impresión pinta la misma
  // pizarra, y con ids repetidos las flechas tomaban la punta (negra) de ella.
  const idPunta = `pz-punta-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  const [ancho, setAncho] = useState(0);
  const [zoomManual, setZoomManual] = useState<number | null>(null);
  const [completa, setCompleta] = useState(false);
  const [sel, setSel] = useState<Seleccion>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [conectando, setConectando] = useState<{ de: string; x?: number; y?: number } | null>(null);
  /** Lo que cambia mientras dura un gesto (mover, redimensionar, alto). */
  const [borrador, setBorrador] = useState<{ elementos?: Record<string, Partial<Elemento>>; alto?: number } | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const imagenes = useImagenes();
  const archivo = useRef<HTMLInputElement>(null);

  // El ancho disponible decide el zoom automático.
  useLayoutEffect(() => {
    const el = marco.current;
    if (!el) return;
    const medir = () => setAncho(el.clientWidth);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [completa]);

  // Ajustar al ancho, pero nunca tan chico que no se lea (en el teléfono se
  // desliza de lado); en solo lectura y al imprimir, entero.
  const ajuste = ancho ? ancho / ANCHO_PIZARRA : 1;
  const zoomAuto = editable ? limitar(ajuste, 0.6, 1) : Math.min(1, ajuste);
  const z = zoomManual ?? zoomAuto;

  const elementos = b.elementos.map((e) => (borrador?.elementos?.[e.id] ? { ...e, ...borrador.elementos[e.id] } : e));
  const porId = new Map(elementos.map((e) => [e.id, e]));
  const alto = borrador?.alto ?? b.alto;

  const cambiar = useCallback((parcial: Partial<BloquePizarra>) => onCambio({ ...b, ...parcial }), [b, onCambio]);
  const cambiarElemento = (id: string, parcial: Partial<Elemento>) =>
    cambiar({ elementos: b.elementos.map((e) => (e.id === id ? { ...e, ...parcial } : e)) });

  /** Pantalla → coordenadas lógicas de la pizarra. */
  const aLogico = useCallback(
    (clientX: number, clientY: number) => {
      const lienzo = marco.current?.querySelector<HTMLElement>(".pz-escala");
      if (!lienzo) return { x: 0, y: 0 };
      const r = lienzo.getBoundingClientRect();
      return { x: (clientX - r.left) / z, y: (clientY - r.top) / z };
    },
    [z]
  );

  /** El centro de lo que se ve: ahí nace lo nuevo. */
  function centroVisible(w: number, h: number) {
    const m = marco.current;
    const cx = m ? (m.scrollLeft + m.clientWidth / 2) / z : ANCHO_PIZARRA / 2;
    const cy = m ? (m.scrollTop + Math.min(m.clientHeight, alto * z) / 2) / z : alto / 2;
    // Cerca del centro, pero en un hueco libre: lo nuevo no nace encima de
    // lo que ya hay (se prueba el centro y luego alrededor, en anillos).
    const libre = (x: number, y: number) =>
      !b.elementos.some((e) => x < e.x + e.w + 16 && x + w + 16 > e.x && y < e.y + e.h + 16 && y + h + 16 > e.y);
    const pasoX = w + 40;
    const pasoY = h + 40;
    for (let anillo = 0; anillo <= 4; anillo++) {
      for (let i = -anillo; i <= anillo; i++) {
        for (let j = -anillo; j <= anillo; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== anillo) continue;
          const x = Math.round(cx - w / 2 + i * pasoX);
          const y = Math.round(cy - h / 2 + j * pasoY);
          if (x >= 0 && x + w <= ANCHO_PIZARRA && y >= 0 && y + h <= ALTO_PIZARRA.max && libre(x, y)) return { x, y };
        }
      }
    }
    const salto = (b.elementos.length % 5) * 18;
    return {
      x: Math.round(limitar(cx - w / 2 + salto, 0, ANCHO_PIZARRA - w)),
      y: Math.round(limitar(cy - h / 2 + salto, 0, Math.max(0, alto - h)))
    };
  }

  function anadir(forma: FormaElemento) {
    const base = elementoNuevo(forma, 0, 0);
    const { x, y } = centroVisible(base.w, base.h);
    const e = { ...base, x, y };
    cambiar({ elementos: [...b.elementos, e], alto: Math.min(ALTO_PIZARRA.max, Math.max(b.alto, y + base.h + 20)) });
    setSel({ tipo: "elemento", id: e.id });
    setEditando(e.id);
  }

  async function anadirImagenes(lista: FileList | null) {
    if (!lista?.length || !imagenes) return;
    setSubiendo(true);
    const nuevos: Elemento[] = [];
    for (const f of Array.from(lista).slice(0, 10)) {
      try {
        const { ruta, proporcion } = await imagenes.subir(f);
        const w = 280;
        const h = Math.round(limitar(w / proporcion, 40, 900));
        const { x, y } = centroVisible(w, h);
        nuevos.push({ ...elementoNuevo("imagen", x + nuevos.length * 24, y + nuevos.length * 24), w, h, ruta });
      } catch (e) {
        aviso({ tono: "error", mensaje: e instanceof Error ? e.message : "No se pudo subir la imagen." });
      }
    }
    setSubiendo(false);
    if (nuevos.length) {
      const fondo = Math.max(alto, ...nuevos.map((n) => n.y + n.h + 20));
      cambiar({ elementos: [...b.elementos, ...nuevos], alto: Math.min(ALTO_PIZARRA.max, fondo) });
      setSel({ tipo: "elemento", id: nuevos[nuevos.length - 1]!.id });
    }
  }

  function quitarSeleccion() {
    if (!sel) return;
    const copia = b;
    if (sel.tipo === "elemento") {
      cambiar({ elementos: b.elementos.filter((e) => e.id !== sel.id), flechas: b.flechas.filter((f) => f.de !== sel.id && f.a !== sel.id) });
    } else {
      cambiar({ flechas: b.flechas.filter((f) => f.id !== sel.id) });
    }
    setSel(null);
    setEditando(null);
    aviso({ mensaje: sel.tipo === "elemento" ? "Elemento eliminado" : "Flecha eliminada", accion: { etiqueta: "Deshacer", alPulsar: () => onCambio(copia) } });
  }

  function conectar(de: string, a: string) {
    setConectando(null);
    if (de === a) return;
    const existe = b.flechas.find((f) => (f.de === de && f.a === a) || (f.de === a && f.a === de));
    if (existe) {
      setSel({ tipo: "flecha", id: existe.id });
      return;
    }
    const f: Flecha = { id: nuevoId(), de, a, punta: "fin", texto: "" };
    cambiar({ flechas: [...b.flechas, f] });
    setSel({ tipo: "flecha", id: f.id });
  }

  // Teclado (con ratón): Supr borra, Esc suelta.
  useEffect(() => {
    if (!editable || !sel || editando) return;
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // Solo si el foco está en esta pizarra o en ningún sitio: Supr en una
      // hoja de cálculo no debe borrar la caja que quedó elegida aquí.
      if (t && t !== document.body && !t.closest(".pz")) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        quitarSeleccion();
      } else if (e.key === "Escape") {
        setSel(null);
        setConectando(null);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  // ── Gestos ─────────────────────────────────────────────────────────────────
  const gesto = useRef<
    | { tipo: "mover"; id: string; x0: number; y0: number; ex: number; ey: number; movido: boolean; yaSeleccionado: boolean }
    | { tipo: "tamano"; id: string; x0: number; y0: number; w0: number; h0: number; proporcion: number | null }
    | { tipo: "alto"; y0: number; alto0: number }
    | { tipo: "conectar"; de: string }
    | null
  >(null);

  // ── Zoom con los dedos (y con el trackpad) ─────────────────────────────────
  // Con eventos táctiles nativos y no con pointer events: así el navegador no
  // se queda con el gesto (acercar toda la página y cancelar los punteros), y
  // funciona aunque los dedos caigan sobre una caja. El punto entre los dedos
  // se queda bajo los dedos: se acerca hacia donde uno pellizca, y mover los
  // dos dedos desplaza el lienzo.
  const zActual = useRef(z);
  const scrollPendiente = useRef<{ left: number; top: number } | null>(null);
  const cancelarGesto = useRef(() => {});
  cancelarGesto.current = () => {
    gesto.current = null;
    setBorrador(null);
    setConectando((c) => (c && c.x !== undefined ? null : c));
  };
  useLayoutEffect(() => {
    zActual.current = z;
    const m = marco.current;
    const s = scrollPendiente.current;
    if (m && s) {
      m.scrollLeft = s.left;
      m.scrollTop = s.top;
    }
    scrollPendiente.current = null;
  }, [z]);

  useEffect(() => {
    const m = marco.current;
    if (!m || m.closest(".bd-impresion, .bd-ia-propuesta")) return;
    /** Lleva el punto lógico (lx, ly) bajo el punto de pantalla (x, y) con zoom z1. */
    const anclar = (a: { lx: number; ly: number; bx: number; by: number }, z1: number, x: number, y: number) => {
      const destino = { left: a.bx + a.lx * z1 - x, top: a.by + a.ly * z1 - y };
      if (z1 === zActual.current) {
        m.scrollLeft = destino.left;
        m.scrollTop = destino.top;
      } else {
        scrollPendiente.current = destino;
        setZoomManual(z1);
      }
    };
    /** Dónde cae (x, y) en la pizarra y dónde está su origen sin desplazar. */
    const ancla = (x: number, y: number) => {
      const r = m.querySelector<HTMLElement>(".pz-escala")!.getBoundingClientRect();
      const z0 = zActual.current;
      return { lx: (x - r.left) / z0, ly: (y - r.top) / z0, bx: r.left + m.scrollLeft, by: r.top + m.scrollTop };
    };
    const dosDedos = (t: TouchList) => {
      const a = t[0]!;
      const c = t[1]!;
      return { x: (a.clientX + c.clientX) / 2, y: (a.clientY + c.clientY) / 2, d: Math.max(1, Math.hypot(a.clientX - c.clientX, a.clientY - c.clientY)) };
    };

    let pellizco: { d0: number; z0: number; lx: number; ly: number; bx: number; by: number } | null = null;
    const empezar = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      const p = dosDedos(e.touches);
      pellizco = { d0: p.d, z0: zActual.current, ...ancla(p.x, p.y) };
      cancelarGesto.current(); // el primer dedo pudo empezar a mover una caja
    };
    const mover = (e: TouchEvent) => {
      if (!pellizco || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const p = dosDedos(e.touches);
      const z1 = Math.round(limitar((pellizco.z0 * p.d) / pellizco.d0, ZOOM.min, ZOOM.max) * 1000) / 1000;
      anclar(pellizco, z1, p.x, p.y);
    };
    const terminar = (e: TouchEvent) => {
      if (e.touches.length < 2) pellizco = null;
    };
    // Trackpad de la PC: el pellizco llega como rueda con Ctrl.
    const rueda = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const z1 = Math.round(limitar(zActual.current * Math.exp(-e.deltaY / 100), ZOOM.min, ZOOM.max) * 1000) / 1000;
      anclar(ancla(e.clientX, e.clientY), z1, e.clientX, e.clientY);
    };
    // Safari tiene sus propios eventos de gesto: que no acerquen la página.
    const sinGesto = (e: Event) => e.preventDefault();

    const op = { capture: true, passive: false } as const;
    m.addEventListener("touchstart", empezar, op);
    m.addEventListener("touchmove", mover, op);
    m.addEventListener("touchend", terminar, op);
    m.addEventListener("touchcancel", terminar, op);
    m.addEventListener("wheel", rueda, { passive: false });
    m.addEventListener("gesturestart", sinGesto);
    m.addEventListener("gesturechange", sinGesto);
    return () => {
      m.removeEventListener("touchstart", empezar, op);
      m.removeEventListener("touchmove", mover, op);
      m.removeEventListener("touchend", terminar, op);
      m.removeEventListener("touchcancel", terminar, op);
      m.removeEventListener("wheel", rueda);
      m.removeEventListener("gesturestart", sinGesto);
      m.removeEventListener("gesturechange", sinGesto);
    };
  }, [completa]);

  function alBajarFondo(e: React.PointerEvent) {
    if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("pz-escala")) {
      setSel(null);
      setEditando(null);
      setConectando(null);
    }
  }
  function bajarEnElemento(e: React.PointerEvent, el: Elemento) {
    if (!editable || e.button > 0) return;
    if (editando === el.id) return; // escribiendo: el toque es del texto
    e.stopPropagation();
    if (conectando) {
      conectar(conectando.de, el.id);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const yaSeleccionado = sel?.tipo === "elemento" && sel.id === el.id;
    setSel({ tipo: "elemento", id: el.id });
    if (editando) setEditando(null);
    gesto.current = { tipo: "mover", id: el.id, x0: e.clientX, y0: e.clientY, ex: el.x, ey: el.y, movido: false, yaSeleccionado };
  }

  function moverGesto(e: React.PointerEvent) {
    const g = gesto.current;
    if (!g) return;
    if (g.tipo === "mover") {
      const dx = e.clientX - g.x0;
      const dy = e.clientY - g.y0;
      if (!g.movido && Math.hypot(dx, dy) < UMBRAL) return;
      g.movido = true;
      const el = porId.get(g.id);
      if (!el) return;
      const x = Math.round(limitar(g.ex + dx / z, 0, ANCHO_PIZARRA - el.w));
      const y = Math.round(limitar(g.ey + dy / z, 0, ALTO_PIZARRA.max - el.h));
      setBorrador((p) => ({ ...p, elementos: { ...p?.elementos, [g.id]: { x, y } } }));
    } else if (g.tipo === "tamano") {
      const el = porId.get(g.id);
      if (!el) return;
      let w = Math.round(limitar(g.w0 + (e.clientX - g.x0) / z, 40, ANCHO_PIZARRA - el.x));
      let h = Math.round(limitar(g.h0 + (e.clientY - g.y0) / z, 30, ALTO_PIZARRA.max - el.y));
      if (g.proporcion) h = Math.round(w / g.proporcion);
      if (g.proporcion && el.y + h > ALTO_PIZARRA.max) {
        h = ALTO_PIZARRA.max - el.y;
        w = Math.round(h * g.proporcion);
      }
      setBorrador((p) => ({ ...p, elementos: { ...p?.elementos, [g.id]: { w, h } } }));
    } else if (g.tipo === "alto") {
      const fondo = b.elementos.reduce((m, x) => Math.max(m, x.y + x.h), 0);
      const nuevo = Math.round(limitar(g.alto0 + (e.clientY - g.y0) / z, Math.max(ALTO_PIZARRA.min, fondo + 10), ALTO_PIZARRA.max));
      setBorrador({ alto: nuevo });
    } else if (g.tipo === "conectar") {
      const p = aLogico(e.clientX, e.clientY);
      setConectando({ de: g.de, x: p.x, y: p.y });
    }
  }

  function soltarGesto(e: React.PointerEvent) {
    const g = gesto.current;
    gesto.current = null;
    if (!g) return;
    if (g.tipo === "mover") {
      if (!g.movido) {
        // Un toque sobre lo ya elegido: a escribir (las imágenes no tienen texto).
        const el = porId.get(g.id);
        if (g.yaSeleccionado && el && el.forma !== "imagen") setEditando(g.id);
        setBorrador(null);
        return;
      }
      const d = borrador?.elementos?.[g.id];
      setBorrador(null);
      if (d) {
        const el = b.elementos.find((x) => x.id === g.id);
        const y = d.y ?? el?.y ?? 0;
        const h = el?.h ?? 0;
        // Soltar cerca del borde de abajo estira la pizarra.
        const nuevoAlto = Math.min(ALTO_PIZARRA.max, Math.max(b.alto, y + h + 20));
        cambiar({ elementos: b.elementos.map((x) => (x.id === g.id ? { ...x, ...d } : x)), alto: nuevoAlto });
      }
    } else if (g.tipo === "tamano") {
      const d = borrador?.elementos?.[g.id];
      setBorrador(null);
      if (d) {
        const el = b.elementos.find((x) => x.id === g.id);
        const nuevoAlto = Math.min(ALTO_PIZARRA.max, Math.max(b.alto, (el?.y ?? 0) + (d.h ?? el?.h ?? 0) + 20));
        cambiar({ elementos: b.elementos.map((x) => (x.id === g.id ? { ...x, ...d } : x)), alto: nuevoAlto });
      }
    } else if (g.tipo === "alto") {
      const a = borrador?.alto;
      setBorrador(null);
      if (a) cambiar({ alto: a });
    } else if (g.tipo === "conectar") {
      // ¿Sobre qué elemento se soltó?
      const bajo = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-el]");
      const destino = bajo?.dataset.el;
      if (destino && destino !== g.de) conectar(g.de, destino);
      else setConectando(null);
    }
  }

  const seleccionado = sel?.tipo === "elemento" ? porId.get(sel.id) : undefined;
  const flechaSel = sel?.tipo === "flecha" ? b.flechas.find((f) => f.id === sel.id) : undefined;

  // ── Pintar ─────────────────────────────────────────────────────────────────
  const lienzo = (
    <div
      className="pz-marco"
      ref={marco}
      // El alto del marco sale del zoom automático, no del manual: al acercar
      // con los dedos el marco no crece (si creciera, no podría desplazarse
      // y lo pellizcado se escaparía de debajo de los dedos).
      style={completa ? undefined : { height: `min(${Math.ceil(alto * zoomAuto) + 2}px, 75vh)` }}
      onPointerDown={alBajarFondo}
      onPointerMove={moverGesto}
      onPointerUp={soltarGesto}
      onPointerCancel={() => {
        gesto.current = null;
        setBorrador(null);
      }}
      data-conectando={conectando ? "" : undefined}
    >
      <div className="pz-lienzo" style={{ width: ANCHO_PIZARRA * z, height: alto * z }}>
        <div className="pz-escala" style={{ width: ANCHO_PIZARRA, height: alto, transform: `scale(${z})` }}>
          <svg className="pz-flechas" width={ANCHO_PIZARRA} height={alto} aria-hidden>
            <defs>
              <marker id={idPunta} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="strokeWidth">
                <path d="M0,1 L9,5 L0,9 z" fill="currentColor" />
              </marker>
            </defs>
            {b.flechas.map((f) => {
              const de = porId.get(f.de);
              const a = porId.get(f.a);
              if (!de || !a) return null;
              const { x1, y1, x2, y2 } = extremosDeFlecha(de, a);
              const elegida = sel?.tipo === "flecha" && sel.id === f.id;
              const punta = `url(#${idPunta})`;
              return (
                <g key={f.id} className="pz-flecha" data-elegida={elegida || undefined}>
                  {editable && (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      className="pz-flecha-toque"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setEditando(null);
                        setConectando(null);
                        setSel({ tipo: "flecha", id: f.id });
                      }}
                    />
                  )}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    className="pz-flecha-linea"
                    markerEnd={f.punta !== "ninguna" ? punta : undefined}
                    markerStart={f.punta === "ambas" ? punta : undefined}
                  />
                  {f.texto && (
                    <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6} className="pz-flecha-texto" textAnchor="middle">
                      {f.texto}
                    </text>
                  )}
                </g>
              );
            })}
            {conectando?.x !== undefined && porId.get(conectando.de) && (() => {
              const de = porId.get(conectando.de)!;
              return (
                <line
                  x1={de.x + de.w / 2}
                  y1={de.y + de.h / 2}
                  x2={conectando.x}
                  y2={conectando.y}
                  className="pz-flecha-linea pz-flecha-guia"
                  markerEnd={`url(#${idPunta})`}
                />
              );
            })()}
          </svg>

          {elementos.map((el) => (
            <ElementoVista
              key={el.id}
              el={el}
              editable={editable}
              elegido={sel?.tipo === "elemento" && sel.id === el.id}
              editando={editando === el.id}
              origenConexion={conectando?.de === el.id}
              onPointerDown={(e) => bajarEnElemento(e, el)}
              onDobleClic={() => editable && el.forma !== "imagen" && setEditando(el.id)}
              onTexto={(texto) => cambiarElemento(el.id, { texto })}
              onTerminar={() => setEditando(null)}
              onTamano={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                gesto.current = { tipo: "tamano", id: el.id, x0: e.clientX, y0: e.clientY, w0: el.w, h0: el.h, proporcion: el.forma === "imagen" ? el.w / el.h : null };
              }}
              onConector={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                setEditando(null);
                gesto.current = { tipo: "conectar", de: el.id };
                const p = aLogico(e.clientX, e.clientY);
                setConectando({ de: el.id, x: p.x, y: p.y });
              }}
            />
          ))}

          {editable && !b.elementos.length && (
            <p className="pz-vacia">Añade cajas, notas o imágenes con la barra de arriba y únelas con flechas.</p>
          )}
        </div>
      </div>
    </div>
  );

  // Pantalla completa va en <body>: un ancestro con `transform` (la entrada
  // animada de la pantalla) atraparía el `position: fixed` dentro de él.
  useEffect(() => {
    if (!completa) return;
    const previo = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("pz-completa-abierta");
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !editando && setCompleta(false);
    window.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = previo;
      document.body.classList.remove("pz-completa-abierta");
      window.removeEventListener("keydown", esc);
    };
  }, [completa, editando]);

  const contenido = (
    <div className="pz" data-completa={completa || undefined}>
      {editable && (
        <input
          data-campo=""
          className="bd-tabla-titulo"
          value={b.titulo}
          maxLength={200}
          placeholder="Título de la pizarra (opcional)"
          aria-label="Título de la pizarra"
          onChange={(e) => cambiar({ titulo: e.target.value })}
        />
      )}
      {!editable && b.titulo && <div className="bd-tabla-titulo">{b.titulo}</div>}

      {editable && (
        <div className="pz-barra bd-no-imprimir" role="toolbar" aria-label="Herramientas de la pizarra">
          <button type="button" className="pz-herr" onClick={() => anadir("caja")} title="Caja">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="4" y="6" width="16" height="12" rx="2" /></svg>
            <span>Caja</span>
          </button>
          <button type="button" className="pz-herr" onClick={() => anadir("nota")} title="Nota">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><path d="M5 4h14v11l-5 5H5z" /><path d="M14 20v-5h5" /></svg>
            <span>Nota</span>
          </button>
          <button type="button" className="pz-herr" onClick={() => anadir("texto")} title="Texto">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M6 6h12M12 6v13" /></svg>
            <span>Texto</span>
          </button>
          <button type="button" className="pz-herr" disabled={subiendo || !imagenes} onClick={() => archivo.current?.click()} title="Imagen de la galería">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M20.5 16l-5-5-8 8" /></svg>
            <span>{subiendo ? "Subiendo…" : "Imagen"}</span>
          </button>
          <button
            type="button"
            className="pz-herr"
            aria-pressed={Boolean(conectando)}
            disabled={b.elementos.length < 2}
            onClick={() => {
              if (conectando) setConectando(null);
              else if (seleccionado) setConectando({ de: seleccionado.id });
              else aviso({ mensaje: "Elige primero la caja de donde sale la flecha" });
            }}
            title="Flecha"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 18L19 5M11 5h8v8" /></svg>
            <span>Flecha</span>
          </button>
          <span className="pz-sep" aria-hidden />
          <button type="button" className="pz-herr pz-herr-icono" aria-label="Alejar" onClick={() => setZoomManual(limitar(z / 1.25, ZOOM.min, ZOOM.max))}>−</button>
          <button type="button" className="pz-zoom" onClick={() => setZoomManual(null)} title="Ajustar al ancho">
            {Math.round(z * 100)} %
          </button>
          <button type="button" className="pz-herr pz-herr-icono" aria-label="Acercar" onClick={() => setZoomManual(limitar(z * 1.25, ZOOM.min, ZOOM.max))}>+</button>
          <button
            type="button"
            className="pz-herr pz-herr-icono"
            aria-label={completa ? "Salir de pantalla completa" : "Pantalla completa"}
            aria-pressed={completa}
            onClick={() => {
              setCompleta((c) => !c);
              setZoomManual(null);
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {completa ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
            </svg>
          </button>
          <input ref={archivo} type="file" accept="image/*" multiple hidden onChange={(e) => { void anadirImagenes(e.target.files); e.target.value = ""; }} />
        </div>
      )}

      {editable && (seleccionado || flechaSel || conectando) && (
        <div className="pz-opciones bd-no-imprimir" role="toolbar" aria-label="Opciones de lo elegido">
          {/* Arrastrando el conector (hay x) la barra no cambia: si cambiara de
              alto, el lienzo se movería bajo el dedo. */}
          {conectando && conectando.x === undefined ? (
            <>
              <span className="pz-ayuda">Toca la caja de destino</span>
              <button type="button" className="bd-mini" onClick={() => setConectando(null)}>Cancelar</button>
            </>
          ) : seleccionado ? (
            <>
              {seleccionado.forma !== "imagen" && (
                <>
                  <div className="pz-colores" role="radiogroup" aria-label="Color">
                    {COLORES_ELEMENTO.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={seleccionado.color === c}
                        aria-label={NOMBRE_COLOR[c]}
                        className="pz-color"
                        data-color={c}
                        onClick={() => cambiarElemento(seleccionado.id, { color: c })}
                      />
                    ))}
                  </div>
                  <select
                    className="pz-select"
                    aria-label="Forma"
                    value={seleccionado.forma}
                    onChange={(e) => cambiarElemento(seleccionado.id, { forma: e.target.value as FormaElemento })}
                  >
                    {(Object.keys(NOMBRE_FORMA) as FormaElemento[]).map((f) => (
                      <option key={f} value={f}>
                        {NOMBRE_FORMA[f]}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="bd-mini" onClick={() => setEditando(seleccionado.id)}>Escribir</button>
                </>
              )}
              <button type="button" className="bd-mini" disabled={b.elementos.length < 2} onClick={() => setConectando({ de: seleccionado.id })}>Flecha →</button>
              <button
                type="button"
                className="bd-mini"
                onClick={() => {
                  const copia = { ...seleccionado, id: nuevoId(), x: Math.min(seleccionado.x + 24, ANCHO_PIZARRA - seleccionado.w), y: seleccionado.y + 24 };
                  cambiar({ elementos: [...b.elementos, copia], alto: Math.min(ALTO_PIZARRA.max, Math.max(b.alto, copia.y + copia.h + 20)) });
                  setSel({ tipo: "elemento", id: copia.id });
                }}
              >
                Duplicar
              </button>
              <button
                type="button"
                className="bd-mini"
                onClick={() => cambiar({ elementos: [...b.elementos.filter((e) => e.id !== seleccionado.id), seleccionado] })}
              >
                Al frente
              </button>
              <button type="button" className="bd-mini bd-mini-peligro" onClick={quitarSeleccion}>Eliminar</button>
            </>
          ) : flechaSel ? (
            <>
              <div className="bd-segmentos" role="radiogroup" aria-label="Puntas">
                {(
                  [
                    ["fin", "→"],
                    ["ambas", "↔"],
                    ["ninguna", "—"]
                  ] as const
                ).map(([p, s]) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={flechaSel.punta === p}
                    aria-label={p === "fin" ? "Una punta" : p === "ambas" ? "Dos puntas" : "Sin puntas"}
                    className="bd-segmento"
                    onClick={() => cambiar({ flechas: b.flechas.map((f) => (f.id === flechaSel.id ? { ...f, punta: p } : f)) })}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <input
                className="pz-etiqueta"
                value={flechaSel.texto}
                maxLength={80}
                placeholder="Etiqueta"
                aria-label="Etiqueta de la flecha"
                onChange={(e) => cambiar({ flechas: b.flechas.map((f) => (f.id === flechaSel.id ? { ...f, texto: e.target.value } : f)) })}
              />
              <button
                type="button"
                className="bd-mini"
                onClick={() => cambiar({ flechas: b.flechas.map((f) => (f.id === flechaSel.id ? { ...f, de: f.a, a: f.de } : f)) })}
              >
                Invertir
              </button>
              <button type="button" className="bd-mini bd-mini-peligro" onClick={quitarSeleccion}>Eliminar</button>
            </>
          ) : null}
        </div>
      )}

      {lienzo}

      {editable && (
        <div
          className="pz-alto bd-no-imprimir"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Arrastra para cambiar el alto de la pizarra"
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            gesto.current = { tipo: "alto", y0: e.clientY, alto0: b.alto };
          }}
          onPointerMove={moverGesto}
          onPointerUp={soltarGesto}
        >
          <span />
        </div>
      )}
    </div>
  );
  return completa ? createPortal(<div className="xr bd-pagina bd-portal-pizarra">{contenido}</div>, document.body) : contenido;
}

function ElementoVista({
  el,
  editable,
  elegido,
  editando,
  origenConexion,
  onPointerDown,
  onDobleClic,
  onTexto,
  onTerminar,
  onTamano,
  onConector
}: {
  el: Elemento;
  editable: boolean;
  elegido: boolean;
  editando: boolean;
  origenConexion: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onDobleClic: () => void;
  onTexto: (t: string) => void;
  onTerminar: () => void;
  onTamano: (e: React.PointerEvent) => void;
  onConector: (e: React.PointerEvent) => void;
}) {
  const url = useUrlImagen(el.forma === "imagen" ? el.ruta : undefined);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editando) return;
    const t = area.current;
    if (!t) return;
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  }, [editando]);

  return (
    <div
      className="pz-el"
      data-el={el.id}
      data-forma={el.forma}
      data-color={el.color}
      data-elegido={elegido || undefined}
      data-origen={origenConexion || undefined}
      data-editable={editable || undefined}
      style={{ left: el.x, top: el.y, width: el.w, height: el.h }}
      onPointerDown={onPointerDown}
      onDoubleClick={onDobleClic}
    >
      {el.forma === "rombo" && (
        <svg className="pz-rombo" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polygon points="50,1.5 98.5,50 50,98.5 1.5,50" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {el.forma === "imagen" ? (
        url ? (
          // eslint-disable-next-line @next/next/no-img-element -- URL firmada de un bucket privado
          <img src={url} alt={el.texto || "Imagen"} draggable={false} />
        ) : (
          <span className="pz-cargando" aria-label="Cargando imagen" />
        )
      ) : editando ? (
        <textarea
          ref={area}
          className="pz-texto pz-texto-campo"
          value={el.texto}
          maxLength={1000}
          aria-label="Texto"
          onChange={(e) => onTexto(e.target.value)}
          onBlur={onTerminar}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onTerminar();
            }
          }}
        />
      ) : (
        <div className="pz-texto">{el.texto || (editable && elegido ? <span className="pz-placeholder">Toca para escribir</span> : null)}</div>
      )}
      {editable && elegido && !editando && (
        <>
          <span className="pz-tirador" onPointerDown={onTamano} aria-label="Cambiar tamaño" role="button" />
          <span className="pz-conector" onPointerDown={onConector} aria-label="Arrastra para unir con una flecha" role="button" />
        </>
      )}
    </div>
  );
}
