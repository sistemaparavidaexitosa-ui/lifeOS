"use client";

// Una hoja de cálculo dentro de un board (D-217). Se porta como Excel: una
// celda activa, rango con Mayús o arrastrando, escribir reemplaza, F2 o doble
// toque edita, Enter baja y Tab avanza, fórmulas con «=», barra de fórmulas,
// copiar/pegar con Excel y Sheets, tirador de relleno, Ctrl+Z.
// El motor (puro y probado) vive en hoja-calculo.ts.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import MenuSurface from "@/components/MenuSurface";
import { NOMBRE_FORMA, nuevoId, type Bloque, type FormaGrafica } from "@/lib/domain/execution/board-bloques.ts";
import Grafica from "./Grafica";
import {
  admiteReferencia,
  alineacionDe,
  aTsv,
  autosuma,
  calcular,
  clave,
  datosDeRango,
  leerRango,
  MAX_GRAFICAS_HOJA,
  type GraficaHoja,
  esError,
  formatoDe,
  funcionesSugeridas,
  HOJA,
  insertarOBorrar,
  leerTsv,
  letra,
  limpiar,
  mostrar,
  nombreRango,
  normalizarFormula,
  pegar,
  rangoEntre,
  rangoUsado,
  rellenar,
  type Alineacion,
  type DatosHoja,
  type Eje,
  type EstiloCelda,
  type Formato,
  type Pos,
  type Rango
} from "@/lib/domain/execution/hoja-calculo.ts";

type BloqueHoja = Extract<Bloque, { tipo: "hoja" }>;

/** Lo último copiado en esta pestaña: si se pega ese mismo texto, se pegan las fórmulas. */
let portapapeles: { tsv: string; crudos: (string | undefined)[][]; estilos: (EstiloCelda | undefined)[][]; origen: Pos } | null = null;

const NOMBRE_FORMATO: Record<Formato | "", string> = { "": "Automático", numero: "Número", moneda: "Moneda", porcentaje: "Porcentaje", texto: "Texto" };

const dentro = (g: Rango, c: number, r: number) => c >= g.c1 && c <= g.c2 && r >= g.r1 && r <= g.r2;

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

// ── Editable ─────────────────────────────────────────────────────────────────

function HojaEditable({ b, calc, onCambio }: { b: BloqueHoja; calc: ReturnType<typeof calcular>; onCambio: (b: Bloque) => void }) {
  const [activa, setActiva] = useState<Pos>({ c: 0, r: 0 });
  const [extremo, setExtremo] = useState<Pos>({ c: 0, r: 0 });
  const [edicion, setEdicion] = useState<{ texto: string; modo: "entrar" | "editar"; desde: "celda" | "barra" } | null>(null);
  const [anchosVivos, setAnchosVivos] = useState<number[] | null>(null);
  const [relleno, setRelleno] = useState<Rango | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; eje: Eje; i: number } | null>(null);
  const [, forzar] = useState(0);
  const rejilla = useRef<HTMLDivElement>(null);
  const marco = useRef<HTMLDivElement>(null);
  const entradaCelda = useRef<HTMLInputElement>(null);
  const entradaBarra = useRef<HTMLInputElement>(null);
  const deshacer = useRef<DatosHoja[]>([]);
  const rehacer = useRef<DatosHoja[]>([]);
  const arrastre = useRef<"rango" | "referencia" | null>(null);
  /** Dónde se metió la última referencia al señalar celdas mientras se escribe una fórmula. */
  const insercion = useRef<{ i: number; j: number; desde: Pos } | null>(null);
  /** El «click» que sigue a tocar una celda para meter su referencia no debe cerrar la edición. */
  const tocoReferencia = useRef(false);

  const g = rangoEntre(activa, extremo);
  const anchos = anchosVivos ?? b.anchos;
  const ancho = (c: number) => anchos[c] ?? HOJA.anchoInicial;
  const kActiva = clave(activa.c, activa.r);
  const crudoActivo = b.celdas[kActiva] ?? "";
  const estiloActivo = b.estilos[kActiva];

  // Si la hoja se encoge (deshacer, borrar filas), la selección no se queda fuera.
  useEffect(() => {
    const ajustar = (p: Pos) => ({ c: Math.min(p.c, b.columnas - 1), r: Math.min(p.r, b.filas - 1) });
    if (activa.c >= b.columnas || activa.r >= b.filas) setActiva(ajustar(activa));
    if (extremo.c >= b.columnas || extremo.r >= b.filas) setExtremo(ajustar(extremo));
  }, [b.columnas, b.filas, activa, extremo]);

  const datos = (): DatosHoja => ({ columnas: b.columnas, filas: b.filas, celdas: b.celdas, estilos: b.estilos, anchos: b.anchos, graficas: b.graficas });

  /** Una gráfica nueva con lo elegido; con una sola celda, con todo lo que tiene la hoja. */
  function insertarGrafica() {
    const graficas = b.graficas ?? [];
    if (graficas.length >= MAX_GRAFICAS_HOJA) return;
    let rango = g;
    if (g.c1 === g.c2 && g.r1 === g.r2) {
      const usado = rangoUsado(b);
      if (!usado.filas) return;
      rango = { c1: 0, r1: 0, c2: Math.max(0, usado.columnas - 1), r2: usado.filas - 1 };
    }
    aplicar({ ...datos(), graficas: [...graficas, { id: nuevoId(), titulo: b.titulo ? `${b.titulo}` : "", forma: "barras", rango: nombreRango(rango).includes(":") ? nombreRango(rango) : `${nombreRango(rango)}:${nombreRango(rango)}` }] });
    requestAnimationFrame(() => marco.current?.closest(".hc")?.querySelector(".hc-grafica:last-child")?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }
  function aplicar(nuevo: DatosHoja) {
    deshacer.current.push(datos());
    if (deshacer.current.length > 100) deshacer.current.shift();
    rehacer.current = [];
    onCambio({ ...b, ...nuevo });
  }
  function historia(de: React.RefObject<DatosHoja[]>, a: React.RefObject<DatosHoja[]>) {
    const previo = de.current.pop();
    if (!previo) return;
    a.current.push(datos());
    onCambio({ ...b, ...previo });
    forzar((n) => n + 1);
  }

  function enfocarRejilla() {
    rejilla.current?.focus({ preventScroll: true });
  }

  // La celda activa siempre a la vista.
  useLayoutEffect(() => {
    marco.current?.querySelector<HTMLElement>(`[data-k="${clave(extremo.c, extremo.r)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [extremo]);

  // Al empezar a editar en la celda, el cursor va al final.
  const empezoEdicion = useRef(false);
  useLayoutEffect(() => {
    if (!edicion) {
      empezoEdicion.current = false;
      return;
    }
    if (empezoEdicion.current) return;
    empezoEdicion.current = true;
    const el = edicion.desde === "celda" ? entradaCelda.current : entradaBarra.current;
    if (el && document.activeElement !== el) {
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [edicion]);

  function seleccionar(p: Pos, extender = false) {
    const q = { c: Math.max(0, Math.min(b.columnas - 1, p.c)), r: Math.max(0, Math.min(b.filas - 1, p.r)) };
    if (extender) setExtremo(q);
    else {
      setActiva(q);
      setExtremo(q);
    }
  }

  function empezarEdicion(texto: string, modo: "entrar" | "editar", desde: "celda" | "barra" = "celda") {
    insercion.current = null;
    setEdicion({ texto, modo, desde });
  }

  /** Guarda lo escrito en la celda activa y se mueve (Enter ↓, Tab →…). */
  function confirmar(texto: string, mover: [number, number] = [0, 0]) {
    const limpio = normalizarFormula(texto.slice(0, HOJA.celda));
    let h = datos();
    if (limpio !== crudoActivo && (limpio.trim() || crudoActivo)) h = pegar(h, activa, [[limpio]], { estilos: [[estiloActivo]] });
    // Enter en la última fila (o Tab en la última columna) abre una más, como una hoja sin fin.
    const destino = { c: activa.c + mover[0], r: activa.r + mover[1] };
    if (destino.r >= h.filas && h.filas < HOJA.maxFilas) h = { ...h, filas: destino.r + 1 };
    if (destino.c >= h.columnas && h.columnas < HOJA.maxColumnas) h = { ...h, columnas: destino.c + 1 };
    if (h.celdas !== b.celdas || h.filas !== b.filas || h.columnas !== b.columnas) aplicar(h);
    setEdicion(null);
    insercion.current = null;
    const q = { c: Math.max(0, Math.min(h.columnas - 1, destino.c)), r: Math.max(0, Math.min(h.filas - 1, destino.r)) };
    setActiva(q);
    setExtremo(q);
    enfocarRejilla();
  }

  function cancelar() {
    setEdicion(null);
    insercion.current = null;
    enfocarRejilla();
  }

  function estilizar(cambio: (e: EstiloCelda) => EstiloCelda) {
    const estilos = { ...b.estilos };
    for (let r = g.r1; r <= g.r2; r++)
      for (let c = g.c1; c <= g.c2; c++) {
        const k = clave(c, r);
        const e = cambio({ ...estilos[k] });
        for (const p of Object.keys(e) as (keyof EstiloCelda)[]) if (e[p] === undefined) delete e[p];
        if (Object.keys(e).length) estilos[k] = e;
        else delete estilos[k];
      }
    aplicar({ ...datos(), estilos });
  }
  const todoNegrita = () => {
    for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) if (!b.estilos[clave(c, r)]?.b) return false;
    return true;
  };
  const negrita = () => {
    const quitar = todoNegrita();
    estilizar((e) => ({ ...e, b: quitar ? undefined : true }));
  };

  // ── Copiar / pegar ─────────────────────────────────────────────────────────
  function copiar(e: React.ClipboardEvent, cortar: boolean) {
    if (edicion) return;
    e.preventDefault();
    const crudos: (string | undefined)[][] = [];
    const estilos: (EstiloCelda | undefined)[][] = [];
    const visibles: string[][] = [];
    for (let r = g.r1; r <= g.r2; r++) {
      crudos.push([]);
      estilos.push([]);
      visibles.push([]);
      for (let c = g.c1; c <= g.c2; c++) {
        const k = clave(c, r);
        crudos[crudos.length - 1]!.push(b.celdas[k]);
        estilos[estilos.length - 1]!.push(b.estilos[k]);
        visibles[visibles.length - 1]!.push(mostrar(calc.valor(c, r), formatoDe(b.celdas[k], b.estilos[k])));
      }
    }
    // Hacia fuera va lo que se ve (como Excel); las fórmulas se quedan para pegar aquí.
    const tsv = aTsv(visibles);
    e.clipboardData.setData("text/plain", tsv);
    portapapeles = { tsv, crudos, estilos, origen: { c: g.c1, r: g.r1 } };
    if (cortar) aplicar(limpiar(datos(), g, true));
  }
  function alPegar(e: React.ClipboardEvent) {
    if (edicion) return;
    e.preventDefault();
    const texto = e.clipboardData.getData("text/plain");
    if (!texto) return;
    const destino = { c: g.c1, r: g.r1 };
    const nuestro = portapapeles && portapapeles.tsv === texto ? portapapeles : null;
    const h = nuestro
      ? pegar(datos(), destino, nuestro.crudos, { origen: nuestro.origen, estilos: nuestro.estilos, llenar: g })
      : pegar(datos(), destino, leerTsv(texto), { llenar: g });
    aplicar(h);
    const filas = nuestro ? nuestro.crudos.length : leerTsv(texto).length;
    const cols = nuestro ? (nuestro.crudos[0]?.length ?? 1) : Math.max(...leerTsv(texto).map((f) => f.length));
    if (filas > 1 || cols > 1) setExtremo({ c: Math.min(h.columnas - 1, destino.c + cols - 1), r: Math.min(h.filas - 1, destino.r + filas - 1) });
  }

  // ── Teclado (sin editar) ───────────────────────────────────────────────────
  function teclaRejilla(e: React.KeyboardEvent) {
    if (edicion || e.target !== e.currentTarget) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const mover = (dc: number, dr: number) => {
      e.preventDefault();
      const desde = e.shiftKey ? extremo : activa;
      // Ctrl+flecha: hasta el borde de la hoja.
      const p = mod ? { c: dc ? (dc > 0 ? b.columnas - 1 : 0) : desde.c, r: dr ? (dr > 0 ? b.filas - 1 : 0) : desde.r } : { c: desde.c + dc, r: desde.r + dr };
      seleccionar(p, e.shiftKey);
    };
    if (mod && (k === "z" || k === "Z")) {
      e.preventDefault();
      if (e.shiftKey) historia(rehacer, deshacer);
      else historia(deshacer, rehacer);
      return;
    }
    if (mod && (k === "y" || k === "Y")) {
      e.preventDefault();
      historia(rehacer, deshacer);
      return;
    }
    if (mod && (k === "b" || k === "B")) {
      e.preventDefault();
      negrita();
      return;
    }
    if (mod && (k === "a" || k === "A")) {
      e.preventDefault();
      setActiva({ c: 0, r: 0 });
      setExtremo({ c: b.columnas - 1, r: b.filas - 1 });
      return;
    }
    if (mod && (k === "d" || k === "D") && g.r2 > g.r1) {
      e.preventDefault();
      aplicar(rellenar(datos(), { ...g, r2: g.r1 }, g));
      return;
    }
    switch (k) {
      case "ArrowUp":
        return mover(0, -1);
      case "ArrowDown":
        return mover(0, 1);
      case "ArrowLeft":
        return mover(-1, 0);
      case "ArrowRight":
        return mover(1, 0);
      case "Tab":
        e.preventDefault();
        return seleccionar({ c: activa.c + (e.shiftKey ? -1 : 1), r: activa.r });
      case "Enter":
        e.preventDefault();
        return seleccionar({ c: activa.c, r: activa.r + (e.shiftKey ? -1 : 1) });
      case "F2":
        e.preventDefault();
        return empezarEdicion(crudoActivo, "editar");
      case "Delete":
      case "Backspace":
        e.preventDefault();
        return aplicar(limpiar(datos(), g));
      case "Escape":
        return setExtremo(activa);
    }
    if (!mod && !e.altKey && k.length === 1) {
      // Escribir sobre una celda la reemplaza.
      e.preventDefault();
      empezarEdicion(k, "entrar");
    } else if (k === "Dead" || k === "Process") {
      // Acentos y teclados que componen: que lo componga la caja de texto.
      empezarEdicion("", "entrar");
    }
  }

  // ── Teclado (editando) ─────────────────────────────────────────────────────
  function teclaEdicion(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!edicion || e.nativeEvent.isComposing) return;
    e.stopPropagation();
    const k = e.key;
    if (k === "Enter") {
      e.preventDefault();
      return confirmar(edicion.texto, [0, e.shiftKey ? -1 : 1]);
    }
    if (k === "Tab") {
      e.preventDefault();
      return confirmar(edicion.texto, [e.shiftKey ? -1 : 1, 0]);
    }
    if (k === "Escape") {
      e.preventDefault();
      return cancelar();
    }
    // Recién escrito (no F2), las flechas guardan y se mueven, como en Excel.
    if (edicion.modo === "entrar" && !edicion.texto.startsWith("=")) {
      const d: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
      if (d[k]) {
        e.preventDefault();
        return confirmar(edicion.texto, d[k]);
      }
    }
  }

  function cambiarTexto(texto: string) {
    if (!edicion) return;
    insercion.current = null;
    setEdicion({ ...edicion, texto });
  }

  const campoEnfocado = () => (document.activeElement === entradaBarra.current ? entradaBarra.current : entradaCelda.current);

  /** Mientras se escribe una fórmula, tocar celdas mete su referencia (A1, o A1:B3 arrastrando). */
  function meterReferencia(desde: Pos, hasta: Pos): boolean {
    if (!edicion) return false;
    const campo = campoEnfocado();
    const texto = edicion.texto;
    const ins = insercion.current;
    const cursor = campo?.selectionStart ?? texto.length;
    const reemplazar = ins && cursor === ins.j;
    if (!reemplazar && !admiteReferencia(texto, cursor)) return false;
    const ref = nombreRango(rangoEntre(desde, hasta));
    const i = reemplazar ? ins.i : cursor;
    const j = reemplazar ? ins.j : cursor;
    const nuevo = texto.slice(0, i) + ref + texto.slice(j);
    insercion.current = { i, j: i + ref.length, desde };
    setEdicion({ ...edicion, texto: nuevo, modo: "editar" });
    requestAnimationFrame(() => {
      const c = campoEnfocado();
      c?.setSelectionRange(i + ref.length, i + ref.length);
    });
    return true;
  }

  // ── Ratón y dedo sobre las celdas ──────────────────────────────────────────
  function bajarEnCelda(e: React.PointerEvent, p: Pos) {
    if (e.button > 0) return;
    if (edicion && edicion.texto.startsWith("=") && !(p.c === activa.c && p.r === activa.r)) {
      if (meterReferencia(p, p)) {
        e.preventDefault(); // que la caja de texto no pierda el foco
        arrastre.current = "referencia";
        tocoReferencia.current = true;
        return;
      }
    }
    if (e.pointerType !== "mouse") return; // con el dedo se elige al soltar (si no fue desplazar)
    if (edicion) {
      if (p.c === activa.c && p.r === activa.r) return;
      confirmar(edicion.texto);
    }
    e.preventDefault();
    enfocarRejilla();
    seleccionar(p, e.shiftKey);
    arrastre.current = "rango";
  }
  function pasarPorCelda(p: Pos) {
    if (arrastre.current === "rango") setExtremo(p);
    else if (arrastre.current === "referencia" && insercion.current) meterReferencia(insercion.current.desde, p);
  }
  function tocarCelda(e: React.MouseEvent, p: Pos) {
    // Solo dedo/lápiz (el ratón ya eligió al bajar). Tocar la activa otra vez, editar.
    if (tocoReferencia.current) {
      tocoReferencia.current = false;
      return;
    }
    if ((e.nativeEvent as PointerEvent).pointerType === "mouse") return;
    if (edicion) {
      if (p.c === activa.c && p.r === activa.r) return;
      confirmar(edicion.texto);
    }
    if (p.c === activa.c && p.r === activa.r && extremo.c === activa.c && extremo.r === activa.r) return empezarEdicion(crudoActivo, "editar");
    seleccionar(p);
    enfocarRejilla();
  }
  useEffect(() => {
    const soltar = () => {
      arrastre.current = null;
    };
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
    return () => {
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
    };
  }, []);

  /** Con el dedo, «pointerenter» no llega a las demás celdas: se busca la celda bajo el dedo. */
  function celdaEn(x: number, y: number): Pos | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-k]");
    if (!el || !marco.current?.contains(el)) return null;
    return { c: Number(el.dataset.c), r: Number(el.dataset.r) };
  }

  // ── Tirador de relleno ─────────────────────────────────────────────────────
  function bajarRelleno(e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setRelleno(g);
  }
  function moverRelleno(e: React.PointerEvent) {
    if (!relleno) return;
    const p = celdaEn(e.clientX, e.clientY);
    if (!p) return;
    // Un solo eje: el que más se alejó del rango.
    const abajo = Math.max(0, p.r - g.r2);
    const arriba = Math.max(0, g.r1 - p.r);
    const der = Math.max(0, p.c - g.c2);
    const izq = Math.max(0, g.c1 - p.c);
    if (Math.max(abajo, arriba) >= Math.max(der, izq)) setRelleno({ ...g, r1: g.r1 - arriba, r2: g.r2 + abajo });
    else setRelleno({ ...g, c1: g.c1 - izq, c2: g.c2 + der });
  }
  function soltarRelleno() {
    if (relleno && (relleno.r1 !== g.r1 || relleno.r2 !== g.r2 || relleno.c1 !== g.c1 || relleno.c2 !== g.c2)) {
      aplicar(rellenar(datos(), g, relleno));
      setActiva({ c: relleno.c1, r: relleno.r1 });
      setExtremo({ c: relleno.c2, r: relleno.r2 });
    }
    setRelleno(null);
    enfocarRejilla();
  }

  // ── Ancho de columnas ──────────────────────────────────────────────────────
  function bajarBorde(e: React.PointerEvent, c: number) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const w0 = ancho(c);
    const base = Array.from({ length: b.columnas }, (_, i) => ancho(i));
    const el = e.currentTarget as HTMLElement;
    const mover = (ev: PointerEvent) => {
      const nuevo = [...base];
      nuevo[c] = Math.round(Math.max(HOJA.anchoMin, Math.min(HOJA.anchoMax, w0 + ev.clientX - x0)));
      setAnchosVivos(nuevo);
    };
    const soltar = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", mover);
      el.removeEventListener("pointerup", soltar);
      el.removeEventListener("pointercancel", soltar);
      const nuevo = [...base];
      nuevo[c] = Math.round(Math.max(HOJA.anchoMin, Math.min(HOJA.anchoMax, w0 + ev.clientX - x0)));
      setAnchosVivos(null);
      if (nuevo[c] !== w0) aplicar({ ...datos(), anchos: nuevo });
    };
    el.addEventListener("pointermove", mover);
    el.addEventListener("pointerup", soltar);
    el.addEventListener("pointercancel", soltar);
  }

  // ── Filas y columnas ───────────────────────────────────────────────────────
  const filaEntera = g.c1 === 0 && g.c2 === b.columnas - 1;
  const columnaEntera = g.r1 === 0 && g.r2 === b.filas - 1;
  function insertar(eje: Eje, en: number, cantidad: number) {
    const h = insertarOBorrar(datos(), eje, en, cantidad);
    aplicar(h);
  }

  // ── Pintar ─────────────────────────────────────────────────────────────────
  const texto = edicion ? edicion.texto : crudoActivo;
  const sugeridas = edicion ? funcionesSugeridas(edicion.texto, edicion.texto.length) : null;
  const formato = estiloActivo?.f ?? "";
  const alineacion = estiloActivo?.a;

  // Suma / promedio / cuenta del rango elegido, como la barra de estado de Excel.
  let resumen: string | null = null;
  if (g.c2 > g.c1 || g.r2 > g.r1) {
    let suma = 0;
    let n = 0;
    let llenas = 0;
    for (let r = g.r1; r <= g.r2; r++)
      for (let c = g.c1; c <= g.c2; c++) {
        const v = calc.valor(c, r);
        if (v !== null && v !== "") llenas++;
        if (typeof v === "number") {
          suma += v;
          n++;
        }
      }
    // Sin formato propio, dos decimales: «10,333.67» y no «10333.6666666667».
    const fmt = formatoDe(b.celdas[kActiva], estiloActivo) ?? "numero";
    resumen = n ? `Suma ${mostrar(suma, fmt)} · Promedio ${mostrar(suma / n, fmt)} · Cuenta ${llenas}` : llenas ? `Cuenta ${llenas}` : null;
  }

  return (
    <div className="hc">
      <input
        data-campo=""
        className="bd-tabla-titulo"
        value={b.titulo}
        maxLength={200}
        placeholder="Título de la hoja (opcional)"
        aria-label="Título de la hoja de cálculo"
        onChange={(e) => onCambio({ ...b, titulo: e.target.value })}
      />

      <div className="hc-barra bd-no-imprimir" role="toolbar" aria-label="Formato de celdas">
        <button type="button" className="hc-herr" aria-label="Deshacer" title="Deshacer (Ctrl+Z)" disabled={!deshacer.current.length} onClick={() => historia(deshacer, rehacer)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 010 12h-3" /></svg>
        </button>
        <button type="button" className="hc-herr" aria-label="Rehacer" title="Rehacer (Ctrl+Y)" disabled={!rehacer.current.length} onClick={() => historia(rehacer, deshacer)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 000 12h3" /></svg>
        </button>
        <span className="hc-sep" aria-hidden />
        <button type="button" className="hc-herr hc-negrita" aria-label="Negritas" title="Negritas (Ctrl+B)" aria-pressed={todoNegrita()} onClick={negrita}>
          B
        </button>
        <select className="hc-select" aria-label="Formato de número" value={formato} onChange={(e) => estilizar((x) => ({ ...x, f: (e.target.value || undefined) as Formato | undefined }))}>
          {(Object.keys(NOMBRE_FORMATO) as (Formato | "")[]).map((f) => (
            <option key={f} value={f}>
              {NOMBRE_FORMATO[f]}
            </option>
          ))}
        </select>
        {(["izq", "centro", "der"] as Alineacion[]).map((a) => (
          <button key={a} type="button" className="hc-herr" aria-label={`Alinear ${a === "izq" ? "a la izquierda" : a === "der" ? "a la derecha" : "al centro"}`} aria-pressed={alineacion === a} onClick={() => estilizar((x) => ({ ...x, a: x.a === a ? undefined : a }))}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d={a === "izq" ? "M4 6h16M4 11h10M4 16h16M4 21h10" : a === "der" ? "M4 6h16M10 11h10M4 16h16M10 21h10" : "M4 6h16M7 11h10M4 16h16M7 21h10"} />
            </svg>
          </button>
        ))}
        <span className="hc-sep" aria-hidden />
        <button
          type="button"
          className="hc-herr"
          aria-label="Autosuma"
          title="Autosuma"
          onClick={() => {
            const f = autosuma(datos(), activa);
            setExtremo(activa);
            empezarEdicion(f, "editar");
          }}
        >
          Σ
        </button>
        <button
          type="button"
          className="hc-herr hc-texto-herr"
          title="Gráfica con las celdas elegidas (etiquetas en la primera columna)"
          disabled={(b.graficas?.length ?? 0) >= MAX_GRAFICAS_HOJA || !Object.keys(b.celdas).length}
          onClick={insertarGrafica}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden style={{ marginRight: 5 }}>
            <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
          </svg>
          Gráfica
        </button>
        <span className="hc-sep" aria-hidden />
        <button type="button" className="hc-herr hc-texto-herr" onClick={(e) => setMenu({ anchor: e.currentTarget, eje: "fila", i: activa.r })}>
          Fila {activa.r + 1}
        </button>
        <button type="button" className="hc-herr hc-texto-herr" onClick={(e) => setMenu({ anchor: e.currentTarget, eje: "columna", i: activa.c })}>
          Columna {letra(activa.c)}
        </button>
      </div>

      <div className="hc-formula">
        <span className="hc-nombre" aria-label="Celda elegida">
          {nombreRango(g)}
        </span>
        <span className="hc-fx" aria-hidden>
          fx
        </span>
        <input
          ref={entradaBarra}
          className="hc-formula-campo"
          value={texto}
          maxLength={HOJA.celda}
          aria-label={`Contenido de ${kActiva}`}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onFocus={() => {
            if (!edicion) empezarEdicion(crudoActivo, "editar", "barra");
          }}
          onChange={(e) => (edicion ? cambiarTexto(e.target.value) : empezarEdicion(e.target.value, "editar", "barra"))}
          onKeyDown={teclaEdicion}
        />
      </div>
      {sugeridas && (
        <div className="hc-sugeridas bd-no-imprimir" role="listbox" aria-label="Funciones">
          {sugeridas.nombres.map((n) => (
            <button
              key={n}
              type="button"
              role="option"
              aria-selected={false}
              className="hc-sugerida"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                const t = edicion!.texto;
                const nuevo = `${t.slice(0, sugeridas.desde)}${n}(`;
                setEdicion({ ...edicion!, texto: nuevo, modo: "editar" });
              }}
            >
              {n}
            </button>
          ))}
        </div>
      )}

      <div
        ref={rejilla}
        className="hc-rejilla"
        tabIndex={0}
        role="grid"
        aria-label={b.titulo || "Hoja de cálculo"}
        aria-rowcount={b.filas}
        aria-colcount={b.columnas}
        onKeyDown={teclaRejilla}
        onCopy={(e) => copiar(e, false)}
        onCut={(e) => copiar(e, true)}
        onPaste={alPegar}
      >
        <div
          className="hc-marco"
          ref={marco}
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse" && arrastre.current === "referencia") {
              const p = celdaEn(e.clientX, e.clientY);
              if (p) pasarPorCelda(p);
            }
          }}
        >
          <table className="hc-tabla" style={{ width: 44 + Array.from({ length: b.columnas }, (_, c) => ancho(c)).reduce((s, w) => s + w, 0) }}>
            <colgroup>
              <col style={{ width: 44 }} />
              {Array.from({ length: b.columnas }, (_, c) => (
                <col key={c} style={{ width: ancho(c) }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th
                  className="hc-esquina"
                  aria-label="Elegir todo"
                  onClick={() => {
                    setActiva({ c: 0, r: 0 });
                    setExtremo({ c: b.columnas - 1, r: b.filas - 1 });
                    enfocarRejilla();
                  }}
                />
                {Array.from({ length: b.columnas }, (_, c) => (
                  <th
                    key={c}
                    className="hc-col"
                    data-elegida={c >= g.c1 && c <= g.c2 ? "" : undefined}
                    onClick={(e) => {
                      if (e.shiftKey) setExtremo({ c, r: b.filas - 1 });
                      else {
                        setActiva({ c, r: 0 });
                        setExtremo({ c, r: b.filas - 1 });
                      }
                      enfocarRejilla();
                    }}
                  >
                    {letra(c)}
                    <span className="hc-borde-col" aria-label={`Cambiar el ancho de la columna ${letra(c)}`} role="separator" onPointerDown={(e) => bajarBorde(e, c)} onClick={(e) => e.stopPropagation()} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: b.filas }, (_, r) => (
                <tr key={r}>
                  <th
                    className="hc-fila"
                    data-elegida={r >= g.r1 && r <= g.r2 ? "" : undefined}
                    onClick={(e) => {
                      if (e.shiftKey) setExtremo({ c: b.columnas - 1, r });
                      else {
                        setActiva({ c: 0, r });
                        setExtremo({ c: b.columnas - 1, r });
                      }
                      enfocarRejilla();
                    }}
                  >
                    {r + 1}
                  </th>
                  {Array.from({ length: b.columnas }, (_, c) => {
                    const k = clave(c, r);
                    const esActiva = c === activa.c && r === activa.r;
                    const v = calc.valor(c, r);
                    const e = b.estilos[k];
                    const enRango = dentro(g, c, r);
                    const esquina = c === g.c2 && r === g.r2;
                    return (
                      <td
                        key={c}
                        data-k={k}
                        data-c={c}
                        data-r={r}
                        role="gridcell"
                        aria-selected={enRango}
                        data-activa={esActiva || undefined}
                        data-rango={enRango && !esActiva ? "" : undefined}
                        data-relleno={relleno && dentro(relleno, c, r) && !enRango ? "" : undefined}
                        data-a={alineacionDe(v, e)}
                        data-b={e?.b || undefined}
                        data-error={esError(v) || undefined}
                        onPointerDown={(ev) => bajarEnCelda(ev, { c, r })}
                        onPointerEnter={(ev) => ev.pointerType === "mouse" && pasarPorCelda({ c, r })}
                        onClick={(ev) => tocarCelda(ev, { c, r })}
                        onDoubleClick={() => !edicion && empezarEdicion(crudoActivo, "editar")}
                      >
                        <span className="hc-valor">{mostrar(v, formatoDe(b.celdas[k], e))}</span>
                        {esActiva && edicion && (
                          <input
                            ref={entradaCelda}
                            className="hc-entrada"
                            value={edicion.texto}
                            maxLength={HOJA.celda}
                            aria-label={`Editar ${k}`}
                            spellCheck={false}
                            autoCapitalize="off"
                            autoCorrect="off"
                            enterKeyHint="next"
                            style={{ width: `max(100%, ${Math.min(60, edicion.texto.length + 2)}ch)` }}
                            onChange={(ev) => cambiarTexto(ev.target.value)}
                            onKeyDown={teclaEdicion}
                            onPointerDown={(ev) => ev.stopPropagation()}
                          />
                        )}
                        {esquina && !edicion && (
                          <span
                            className="hc-tirador"
                            aria-label="Arrastra para rellenar"
                            role="button"
                            onPointerDown={bajarRelleno}
                            onPointerMove={moverRelleno}
                            onPointerUp={soltarRelleno}
                            onPointerCancel={() => setRelleno(null)}
                          />
                        )}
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
        <button type="button" className="bd-mini" disabled={b.filas >= HOJA.maxFilas} onClick={() => aplicar({ ...datos(), filas: Math.min(HOJA.maxFilas, b.filas + 10) })}>
          + 10 filas
        </button>
        <button type="button" className="bd-mini" disabled={b.columnas >= HOJA.maxColumnas} onClick={() => aplicar({ ...datos(), columnas: b.columnas + 1 })}>
          + Columna
        </button>
        {resumen && <span className="hc-resumen" aria-live="polite">{resumen}</span>}
      </div>

      <GraficasDeHoja b={b} seleccion={nombreRango(g)} onCambio={(graficas) => aplicar({ ...datos(), graficas })} />

      {menu && (
        <MenuSurface anchor={menu.anchor} onClose={() => setMenu(null)} label={menu.eje === "fila" ? "Filas" : "Columnas"} align="start" width={240}>
          <div className="xr-menu bd-menu">
            {(menu.eje === "fila"
              ? ([
                  ["Insertar fila arriba", () => insertar("fila", g.r1, 1), b.filas >= HOJA.maxFilas],
                  ["Insertar fila abajo", () => insertar("fila", g.r2 + 1, 1), b.filas >= HOJA.maxFilas],
                  [filaEntera || g.r2 > g.r1 ? `Borrar filas ${g.r1 + 1}–${g.r2 + 1}` : `Borrar fila ${g.r1 + 1}`, () => insertar("fila", g.r1, -(g.r2 - g.r1 + 1)), b.filas - (g.r2 - g.r1 + 1) < 1]
                ] as [string, () => void, boolean][])
              : ([
                  ["Insertar columna a la izquierda", () => insertar("columna", g.c1, 1), b.columnas >= HOJA.maxColumnas],
                  ["Insertar columna a la derecha", () => insertar("columna", g.c2 + 1, 1), b.columnas >= HOJA.maxColumnas],
                  [columnaEntera || g.c2 > g.c1 ? `Borrar columnas ${letra(g.c1)}–${letra(g.c2)}` : `Borrar columna ${letra(g.c1)}`, () => insertar("columna", g.c1, -(g.c2 - g.c1 + 1)), b.columnas - (g.c2 - g.c1 + 1) < 1]
                ] as [string, () => void, boolean][])
            ).map(([etiqueta, accion, no], i) => (
              <button
                key={etiqueta}
                type="button"
                role="menuitem"
                className={`xr-menu-item${i === 2 ? " bd-menu-peligro" : ""}`}
                disabled={no}
                onClick={() => {
                  setMenu(null);
                  accion();
                  enfocarRejilla();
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
