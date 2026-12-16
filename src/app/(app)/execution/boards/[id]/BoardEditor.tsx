"use client";

// El editor de un board (D-215). Una página de bloques al estilo de Notion:
// se escribe directo, Enter abre un bloque nuevo, «/» en un bloque vacío abre
// el menú de bloques, y cada bloque tiene su asa (⋮⋮) para moverlo,
// duplicarlo, convertirlo o borrarlo. Se guarda solo, como las notas.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MenuSurface from "@/components/MenuSurface";
import {
  bloqueVacio,
  boardACsv,
  boardAHojas,
  esTipoTexto,
  nombreDeArchivo,
  nuevoId,
  NOMBRE_TIPO,
  type Bloque,
  type TipoBloque,
  type TipoCreable
} from "@/lib/domain/execution/board-bloques.ts";
import { crearXlsx } from "@/lib/domain/export/xlsx.ts";
import { borrarBoard, guardarBoard, pedirBloquesIa } from "../../boards-actions";
import Sheet from "../../ui/Sheet";
import Avisos, { aviso, cerrarAviso } from "../../ui/avisos";
import { BloqueVista, IconoTipo, type Foco } from "./Bloques";
import { ProveedorImagenes, useImagenes } from "./imagenes";

type EstadoGuardado = "guardado" | "pendiente" | "guardando" | "error" | "conflicto";

const ESPERA_MS = 800;

const TIPOS_MENU: TipoBloque[] = ["texto", "titulo", "subtitulo", "lista", "numerada", "tareas", "imagen", "pizarra", "tabla", "hoja", "grafica", "cita", "aviso", "separador"];

export default function BoardEditor(props: Parameters<typeof Editor>[0] & { urls: Record<string, string> }) {
  const { urls, ...resto } = props;
  return (
    <ProveedorImagenes boardId={props.id} iniciales={urls}>
      <Editor {...resto} />
    </ProveedorImagenes>
  );
}

function Editor({
  id,
  titulo: tituloInicial,
  bloques: bloquesIniciales,
  version: versionInicial,
  proyecto,
  tarea,
  editable,
  iaDisponible
}: {
  id: string;
  titulo: string;
  bloques: Bloque[];
  version: number;
  proyecto: { id: string; titulo: string };
  tarea: { id: string; titulo: string } | null;
  editable: boolean;
  iaDisponible: boolean;
}) {
  const router = useRouter();
  const [titulo, setTitulo] = useState(tituloInicial);
  const [bloques, setBloques] = useState<Bloque[]>(bloquesIniciales);
  const [estado, setEstado] = useState<EstadoGuardado>("guardado");
  const [foco, setFoco] = useState<Foco | null>(null);

  // ── Guardado ───────────────────────────────────────────────────────────────
  const version = useRef(versionInicial);
  const ultimo = useRef({ titulo: tituloInicial, bloques: bloquesIniciales });
  const sucio = useRef(false);
  const enVuelo = useRef(false);
  const timer = useRef<number | null>(null);
  const conflicto = useRef(false);

  const guardar = useCallback(async () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (!sucio.current || conflicto.current) return;
    if (enVuelo.current) return; // al volver, el que está en vuelo relanza
    enVuelo.current = true;
    sucio.current = false;
    setEstado("guardando");
    const { titulo: t, bloques: b } = ultimo.current;
    const r = await guardarBoard({ id, titulo: t.trim() || "Sin título", bloques: b, version: version.current }).catch(() => ({
      ok: false as const,
      reason: "Sin conexión."
    }));
    enVuelo.current = false;
    if (r.ok) {
      version.current = r.version;
      if (sucio.current) void guardar();
      else setEstado("guardado");
      return;
    }
    if ("conflicto" in r && r.conflicto) {
      conflicto.current = true;
      setEstado("conflicto");
      aviso({ id: "board-conflicto", tono: "error", mensaje: r.reason, duracion: 15000, accion: { etiqueta: "Recargar", alPulsar: () => window.location.reload() } });
      return;
    }
    sucio.current = true;
    setEstado("error");
    aviso({ id: "board-error", tono: "error", mensaje: "No se guardó el board", detalle: r.reason, accion: { etiqueta: "Reintentar", alPulsar: () => void guardar() } });
  }, [id]);

  const programar = useCallback(() => {
    sucio.current = true;
    setEstado((e) => (e === "conflicto" ? e : "pendiente"));
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void guardar(), ESPERA_MS);
  }, [guardar]);

  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    ultimo.current = { titulo, bloques };
    if (editable) programar();
  }, [titulo, bloques, editable, programar]);

  // Al salir (otra pestaña, cerrar, navegar) lo pendiente se guarda ya.
  useEffect(() => {
    const ya = () => void guardar();
    const visible = () => document.visibilityState === "hidden" && ya();
    window.addEventListener("pagehide", ya);
    document.addEventListener("visibilitychange", visible);
    const antesDeSalir = (e: BeforeUnloadEvent) => {
      if (sucio.current || enVuelo.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", antesDeSalir);
    return () => {
      window.removeEventListener("pagehide", ya);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("beforeunload", antesDeSalir);
      ya();
    };
  }, [guardar]);

  // ── Edición ────────────────────────────────────────────────────────────────
  const cambiar = useCallback((b: Bloque) => setBloques((prev) => prev.map((x) => (x.id === b.id ? b : x))), []);

  const insertar = useCallback((nuevos: Bloque[], despuesDe: string | null, enfocar = true) => {
    setBloques((prev) => {
      const i = despuesDe ? prev.findIndex((x) => x.id === despuesDe) : prev.length - 1;
      return [...prev.slice(0, i + 1), ...nuevos, ...prev.slice(i + 1)];
    });
    if (enfocar && nuevos[0]) setFoco({ id: nuevos[0].id, donde: "inicio" });
  }, []);

  const reemplazar = useCallback((idViejo: string, nuevo: Bloque) => {
    setBloques((prev) => prev.map((x) => (x.id === idViejo ? nuevo : x)));
    setFoco({ id: nuevo.id, donde: "inicio" });
  }, []);

  const quitar = useCallback((idBloque: string, enfocarAnterior: boolean) => {
    setBloques((prev) => {
      const i = prev.findIndex((x) => x.id === idBloque);
      if (i === -1) return prev;
      const anterior = prev[i - 1];
      if (enfocarAnterior && anterior) setFoco({ id: anterior.id, donde: "final" });
      return prev.filter((x) => x.id !== idBloque);
    });
  }, []);

  const mover = useCallback((idBloque: string, delta: -1 | 1) => {
    setBloques((prev) => {
      const i = prev.findIndex((x) => x.id === idBloque);
      const j = i + delta;
      if (i === -1 || j < 0 || j >= prev.length) return prev;
      const copia = [...prev];
      [copia[i], copia[j]] = [copia[j] as Bloque, copia[i] as Bloque];
      return copia;
    });
  }, []);

  // ── Menús ──────────────────────────────────────────────────────────────────
  /** Menú de bloques: insertar después de `despuesDe`, o convertir `reemplaza`. */
  const [menuBloques, setMenuBloques] = useState<{ anchor: HTMLElement; despuesDe: string | null; reemplaza?: string } | null>(null);
  const [menuAsa, setMenuAsa] = useState<{ anchor: HTMLElement; id: string } | null>(null);
  const [menuExportar, setMenuExportar] = useState<HTMLElement | null>(null);
  const [menuMas, setMenuMas] = useState<HTMLElement | null>(null);

  // ── Imágenes de la galería ─────────────────────────────────────────────────
  const imagenes = useImagenes();
  const selectorFotos = useRef<HTMLInputElement>(null);
  const destinoFotos = useRef<{ despuesDe: string | null; reemplaza?: string }>({ despuesDe: null });

  async function subirFotos(lista: FileList | null) {
    if (!lista?.length || !imagenes) return;
    const { despuesDe, reemplaza } = destinoFotos.current;
    const idAviso = aviso({ mensaje: lista.length === 1 ? "Subiendo imagen…" : `Subiendo ${lista.length} imágenes…`, duracion: 60000 });
    const nuevos: Bloque[] = [];
    for (const f of Array.from(lista).slice(0, 10)) {
      try {
        const { ruta, proporcion } = await imagenes.subir(f);
        nuevos.push({ id: nuevoId(), tipo: "imagen", ruta, ancho: proporcion < 1 ? 50 : 100, proporcion, pie: "" });
      } catch (e) {
        aviso({ tono: "error", mensaje: e instanceof Error ? e.message : "No se pudo subir la imagen." });
      }
    }
    cerrarAviso(idAviso);
    if (!nuevos.length) return;
    // Un bloque vacío desde el que se pidió con «/» se sustituye; si no, debajo.
    const vacio = reemplaza ? bloques.find((x) => x.id === reemplaza && "texto" in x && !x.texto) : undefined;
    setBloques((prev) => {
      const sinVacio = vacio ? prev.filter((x) => x.id !== vacio.id) : prev;
      const ancla = vacio ? prev[prev.findIndex((x) => x.id === vacio.id) - 1]?.id ?? null : despuesDe;
      const i = ancla ? sinVacio.findIndex((x) => x.id === ancla) : vacio ? -1 : sinVacio.length - 1;
      return [...sinVacio.slice(0, i + 1), ...nuevos, ...sinVacio.slice(i + 1)];
    });
    aviso({ mensaje: nuevos.length === 1 ? "Imagen añadida" : `${nuevos.length} imágenes añadidas` });
  }

  function elegirTipo(tipo: TipoBloque) {
    const m = menuBloques;
    setMenuBloques(null);
    if (!m) return;
    if (tipo === "imagen") {
      destinoFotos.current = { despuesDe: m.despuesDe, reemplaza: m.reemplaza };
      selectorFotos.current?.click();
      return;
    }
    const nuevo = bloqueVacio(tipo);
    if (m.reemplaza) reemplazar(m.reemplaza, nuevo);
    else insertar([nuevo], m.despuesDe);
  }

  /** Convertir conservando el contenido cuando se puede (texto ↔ texto, listas ↔ listas). */
  function convertir(b: Bloque, tipo: TipoBloque) {
    setMenuAsa(null);
    const lineas =
      "texto" in b ? b.texto.split("\n") : b.tipo === "lista" || b.tipo === "numerada" ? b.items : b.tipo === "tareas" ? b.items.map((i) => i.texto) : [""];
    let nuevo: Bloque;
    if (esTipoTexto(tipo)) nuevo = { id: b.id, tipo, texto: lineas.join("\n") };
    else if (tipo === "lista" || tipo === "numerada") nuevo = { id: b.id, tipo, items: lineas.length ? lineas : [""] };
    else if (tipo === "tareas")
      nuevo = { id: b.id, tipo, items: b.tipo === "tareas" ? b.items : (lineas.length ? lineas : [""]).map((texto) => ({ texto, hecho: false })) };
    else nuevo = bloqueVacio(tipo as TipoCreable, b.id);
    reemplazar(b.id, nuevo);
  }

  // ── IA ─────────────────────────────────────────────────────────────────────
  const [ia, setIa] = useState<{ despuesDe: string | null } | null>(null);

  function abrirIa(despuesDe: string | null) {
    setMenuBloques(null);
    setMenuAsa(null);
    setIa({ despuesDe });
  }

  // ── Exportar ───────────────────────────────────────────────────────────────
  function descargar(datos: BlobPart, tipo: string, nombre: string) {
    const url = URL.createObjectURL(new Blob([datos], { type: tipo }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function exportar(formato: "csv" | "xlsx" | "pdf") {
    setMenuExportar(null);
    const t = titulo.trim() || "Board";
    if (formato === "csv") descargar(boardACsv(bloques), "text/csv;charset=utf-8", nombreDeArchivo(t, "csv"));
    else if (formato === "xlsx")
      descargar(crearXlsx(boardAHojas(t, bloques)) as BlobPart, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nombreDeArchivo(t, "xlsx"));
    else {
      // El PDF es la hoja de impresión del navegador («Guardar como PDF»):
      // board.css deja solo el board, en claro y sin controles.
      const previo = document.title;
      document.title = t;
      window.print();
      document.title = previo;
    }
  }

  const etiquetaEstado =
    estado === "guardando" || estado === "pendiente" ? "Guardando…" : estado === "error" ? "Sin guardar" : estado === "conflicto" ? "Desactualizado" : "Guardado";

  const volver = `/execution?project=${proyecto.id}&view=boards`;

  return (
    <div className="bd-pagina">
      <nav className="bd-migas bd-no-imprimir" aria-label="Ubicación">
        <Link href={volver} className="bd-volver">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span>{proyecto.titulo}</span>
        </Link>
        {tarea && (
          <Link href={`/execution?project=${proyecto.id}&task=${tarea.id}`} className="bd-miga-tarea" title="Abrir la tarea">
            {tarea.titulo}
          </Link>
        )}
      </nav>

      <header className="bd-cabecera">
        <TituloEditable valor={titulo} editable={editable} onCambio={setTitulo} onEnter={() => {
          if (!bloques.length) insertar([bloqueVacio("texto")], null);
          else setFoco({ id: bloques[0]!.id, donde: "inicio" });
        }} />
        <div className="bd-acciones bd-no-imprimir">
          {editable && (
            <span className="bd-estado" data-estado={estado} aria-live="polite">
              {etiquetaEstado}
            </span>
          )}
          {editable && (
            <button type="button" className="bd-boton bd-boton-ia" onClick={() => abrirIa(null)}>
              <Chispa /> IA
            </button>
          )}
          <button type="button" className="bd-boton" aria-haspopup="menu" onClick={(e) => setMenuExportar(e.currentTarget)}>
            Exportar
          </button>
          {editable && (
            <button type="button" className="bd-boton bd-boton-icono" aria-label="Más opciones" onClick={(e) => setMenuMas(e.currentTarget)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </button>
          )}
        </div>
      </header>

      <div className="bd-bloques">
        {bloques.map((b, i) => (
          <div key={b.id} className="bd-bloque" data-tipo={b.tipo} data-bloque={b.id}>
            {editable && (
              <button
                type="button"
                className="bd-asa bd-no-imprimir"
                aria-label={`Opciones del bloque ${NOMBRE_TIPO[b.tipo]}`}
                onClick={(e) => setMenuAsa({ anchor: e.currentTarget, id: b.id })}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <circle cx="9" cy="6" r="1.6" />
                  <circle cx="15" cy="6" r="1.6" />
                  <circle cx="9" cy="12" r="1.6" />
                  <circle cx="15" cy="12" r="1.6" />
                  <circle cx="9" cy="18" r="1.6" />
                  <circle cx="15" cy="18" r="1.6" />
                </svg>
              </button>
            )}
            <div className="bd-bloque-cuerpo">
              <BloqueVista
                bloque={b}
                editable={editable}
                foco={foco?.id === b.id ? foco : null}
                onFocoAplicado={() => setFoco(null)}
                onCambio={cambiar}
                onReemplazar={(nb) => reemplazar(b.id, nb)}
                onNuevoDespues={(nuevo) => insertar([nuevo], b.id)}
                onQuitar={() => quitar(b.id, true)}
                onSlash={(anchor) => setMenuBloques({ anchor, despuesDe: b.id, reemplaza: b.id })}
                onIrA={(dir) => {
                  const otro = bloques[i + dir];
                  if (otro) setFoco({ id: otro.id, donde: dir < 0 ? "final" : "inicio" });
                }}
              />
            </div>
          </div>
        ))}

        {editable && (
          <div className="bd-pie bd-no-imprimir">
            <button
              type="button"
              className="bd-anadir"
              onClick={(e) => setMenuBloques({ anchor: e.currentTarget, despuesDe: bloques.at(-1)?.id ?? null })}
            >
              <span aria-hidden>+</span> Añadir bloque
            </button>
            <button type="button" className="bd-anadir" onClick={() => abrirIa(bloques.at(-1)?.id ?? null)}>
              <Chispa /> Crear con IA
            </button>
          </div>
        )}
        {!editable && !bloques.length && <p className="bd-vacio">Este board está vacío.</p>}
        {editable && !bloques.length && (
          <p className="bd-vacio bd-no-imprimir">
            Escribe, añade una tabla o una gráfica, o pídele a la IA lo que necesitas para «{tarea?.titulo ?? titulo}».
          </p>
        )}
      </div>

      {menuBloques && (
        <MenuSurface anchor={menuBloques.anchor} onClose={() => setMenuBloques(null)} label="Bloques" align="start" width={240}>
          <div className="xr-menu bd-menu">
            <button type="button" role="menuitem" className="xr-menu-item bd-menu-ia" onClick={() => abrirIa(menuBloques.reemplaza ?? menuBloques.despuesDe)}>
              <span className="bd-menu-icono">
                <Chispa />
              </span>
              Pedir a la IA…
            </button>
            <div className="bd-menu-sep" role="separator" />
            {TIPOS_MENU.map((t) => (
              <button key={t} type="button" role="menuitem" className="xr-menu-item" onClick={() => elegirTipo(t)}>
                <span className="bd-menu-icono">
                  <IconoTipo tipo={t} />
                </span>
                {NOMBRE_TIPO[t]}
              </button>
            ))}
          </div>
        </MenuSurface>
      )}

      {menuAsa && (() => {
        const b = bloques.find((x) => x.id === menuAsa.id);
        if (!b) return null;
        const i = bloques.indexOf(b);
        const conversiones = (["texto", "titulo", "subtitulo", "lista", "numerada", "tareas", "cita", "aviso"] as TipoBloque[]).filter((t) => t !== b.tipo);
        const convertible = esTipoTexto(b.tipo) || b.tipo === "lista" || b.tipo === "numerada" || b.tipo === "tareas";
        return (
          <MenuSurface anchor={menuAsa.anchor} onClose={() => setMenuAsa(null)} label="Opciones del bloque" align="start" width={240}>
            <div className="xr-menu bd-menu">
              <button type="button" role="menuitem" className="xr-menu-item" disabled={i === 0} onClick={() => { mover(b.id, -1); setMenuAsa(null); }}>
                Subir
              </button>
              <button type="button" role="menuitem" className="xr-menu-item" disabled={i === bloques.length - 1} onClick={() => { mover(b.id, 1); setMenuAsa(null); }}>
                Bajar
              </button>
              <button
                type="button"
                role="menuitem"
                className="xr-menu-item"
                onClick={() => {
                  setMenuAsa(null);
                  insertar([{ ...structuredClone(b), id: nuevoId() }], b.id, false);
                }}
              >
                Duplicar
              </button>
              <button
                type="button"
                role="menuitem"
                className="xr-menu-item"
                onClick={() => {
                  const anchor = menuAsa.anchor;
                  setMenuAsa(null);
                  setMenuBloques({ anchor, despuesDe: b.id });
                }}
              >
                Insertar debajo…
              </button>
              <button type="button" role="menuitem" className="xr-menu-item" onClick={() => abrirIa(b.id)}>
                Pedir a la IA debajo…
              </button>
              {convertible && (
                <>
                  <div className="bd-menu-sep" role="separator" />
                  <span className="bd-menu-titulo">Convertir en</span>
                  {conversiones.map((t) => (
                    <button key={t} type="button" role="menuitem" className="xr-menu-item" onClick={() => convertir(b, t)}>
                      <span className="bd-menu-icono">
                        <IconoTipo tipo={t} />
                      </span>
                      {NOMBRE_TIPO[t]}
                    </button>
                  ))}
                </>
              )}
              <div className="bd-menu-sep" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="xr-menu-item bd-menu-peligro"
                onClick={() => {
                  setMenuAsa(null);
                  const copia = bloques;
                  quitar(b.id, false);
                  aviso({ mensaje: `${NOMBRE_TIPO[b.tipo]} eliminado`, accion: { etiqueta: "Deshacer", alPulsar: () => setBloques(copia) } });
                }}
              >
                Eliminar
              </button>
            </div>
          </MenuSurface>
        );
      })()}

      {menuExportar && (
        <MenuSurface anchor={menuExportar} onClose={() => setMenuExportar(null)} label="Exportar" align="end" width={220}>
          <div className="xr-menu bd-menu">
            <button type="button" role="menuitem" className="xr-menu-item" onClick={() => exportar("xlsx")}>
              Excel (.xlsx)
            </button>
            <button type="button" role="menuitem" className="xr-menu-item" onClick={() => exportar("csv")}>
              CSV (tablas)
            </button>
            <button type="button" role="menuitem" className="xr-menu-item" onClick={() => exportar("pdf")}>
              PDF (imprimir)
            </button>
          </div>
        </MenuSurface>
      )}

      {menuMas && (
        <MenuSurface anchor={menuMas} onClose={() => setMenuMas(null)} label="Más opciones" align="end" width={220}>
          <div className="xr-menu bd-menu">
            <button
              type="button"
              role="menuitem"
              className="xr-menu-item bd-menu-peligro"
              onClick={async () => {
                setMenuMas(null);
                if (!window.confirm(`¿Borrar el board «${titulo}»? No se puede deshacer.`)) return;
                conflicto.current = true; // nada más que guardar
                const r = await borrarBoard(id);
                if (r.ok) router.push(volver);
                else {
                  conflicto.current = false;
                  aviso({ tono: "error", mensaje: r.reason ?? "No se pudo borrar." });
                }
              }}
            >
              Borrar board
            </button>
          </div>
        </MenuSurface>
      )}

      <PanelIa
        abierto={ia !== null}
        boardId={id}
        disponible={iaDisponible}
        pendiente={estado !== "guardado"}
        guardarAntes={guardar}
        onCerrar={() => setIa(null)}
        onInsertar={(nuevos) => {
          insertar(nuevos, ia?.despuesDe ?? bloques.at(-1)?.id ?? null, false);
          setIa(null);
          aviso({ mensaje: nuevos.length === 1 && nuevos[0] ? `Se insertó: ${NOMBRE_TIPO[nuevos[0].tipo]}` : `${nuevos.length} bloques insertados` });
          window.setTimeout(() => {
            document.querySelector(`[data-bloque="${nuevos[0]?.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 60);
        }}
      />

      <input ref={selectorFotos} type="file" accept="image/*" multiple hidden onChange={(e) => { void subirFotos(e.target.files); e.target.value = ""; }} />
      <Avisos />
      <CopiaImpresion titulo={titulo} bloques={bloques} tarea={tarea?.titulo ?? null} proyecto={proyecto.titulo} />
    </div>
  );
}

/**
 * Lo que sale en el PDF: el board en solo lectura, fuera del armazón de la
 * app (que recorta con sus contenedores) y sin controles ni textos de ayuda.
 * Vive siempre montado, fuera de la pantalla, para que las gráficas ya estén
 * medidas cuando el navegador imprime —también con Ctrl+P—.
 */
function CopiaImpresion({ titulo, bloques, tarea, proyecto }: { titulo: string; bloques: Bloque[]; tarea: string | null; proyecto: string }) {
  const [destino, setDestino] = useState<HTMLElement | null>(null);
  useEffect(() => setDestino(document.body), []);
  if (!destino) return null;
  return createPortal(
    <div className="bd-impresion" aria-hidden>
      <p className="bd-impresion-migas">{tarea ? `${proyecto} · ${tarea}` : proyecto}</p>
      <h1 className="bd-impresion-titulo">{titulo || "Sin título"}</h1>
      {bloques.map((b) => (
        <div key={b.id} className="bd-bloque" data-tipo={b.tipo}>
          <div className="bd-bloque-cuerpo">
            <BloqueVista bloque={b} editable={false} foco={null} onFocoAplicado={() => {}} onCambio={() => {}} onReemplazar={() => {}} onNuevoDespues={() => {}} onQuitar={() => {}} onSlash={() => {}} onIrA={() => {}} />
          </div>
        </div>
      ))}
    </div>,
    destino
  );
}

function TituloEditable({ valor, editable, onCambio, onEnter }: { valor: string; editable: boolean; onCambio: (v: string) => void; onEnter: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [valor]);
  return (
    <textarea
      ref={ref}
      className="bd-titulo"
      value={valor}
      rows={1}
      readOnly={!editable}
      maxLength={200}
      placeholder="Sin título"
      aria-label="Título del board"
      onChange={(e) => onCambio(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
}

export function Chispa() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9L12 2.5zM18.5 15l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z" />
    </svg>
  );
}

// ── Panel de IA ──────────────────────────────────────────────────────────────

const SUGERENCIAS: { etiqueta: string; texto: string }[] = [
  { etiqueta: "Tabla", texto: "Una tabla con " },
  { etiqueta: "Hoja de cálculo", texto: "Una hoja de cálculo con fórmulas para " },
  { etiqueta: "Gráfica", texto: "Una gráfica de " },
  { etiqueta: "Casillas", texto: "Una lista de pendientes para " },
  { etiqueta: "Pasos", texto: "Los pasos para " },
  { etiqueta: "Diagrama", texto: "Un diagrama de flujo en pizarra de " },
  { etiqueta: "Resumen", texto: "Un resumen de lo que hay en este board" },
  { etiqueta: "Ideas", texto: "Ideas para " }
];

function PanelIa({
  abierto,
  boardId,
  disponible,
  pendiente,
  guardarAntes,
  onCerrar,
  onInsertar
}: {
  abierto: boolean;
  boardId: string;
  disponible: boolean;
  pendiente: boolean;
  guardarAntes: () => Promise<void>;
  onCerrar: () => void;
  onInsertar: (b: Bloque[]) => void;
}) {
  const [pedido, setPedido] = useState("");
  const [investigar, setInvestigar] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [propuesta, setPropuesta] = useState<Bloque[] | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!abierto) return;
    setPropuesta(null);
    setError(null);
    const t = window.setTimeout(() => campo.current?.focus(), 320);
    return () => window.clearTimeout(t);
  }, [abierto]);

  async function generar() {
    if (pedido.trim().length < 3 || cargando) return;
    setCargando(true);
    setError(null);
    setPropuesta(null);
    // La IA lee el board guardado: lo escrito hace un segundo también cuenta.
    if (pendiente) await guardarAntes();
    const r = await pedirBloquesIa({ boardId, pedido, investigar }).catch(() => ({ ok: false as const, reason: "Sin conexión." }));
    setCargando(false);
    if (r.ok) setPropuesta(r.bloques);
    else setError(r.reason);
  }

  return (
    <Sheet
      open={abierto}
      onClose={onCerrar}
      title="Crear con IA"
      footer={
        disponible ? (
          propuesta ? (
            <div className="bd-ia-pie">
              <button type="button" className="bd-boton" onClick={() => setPropuesta(null)}>
                Cambiar pedido
              </button>
              <button type="button" className="bd-boton bd-boton-primario" onClick={() => onInsertar(propuesta)}>
                Insertar
              </button>
            </div>
          ) : (
            <div className="bd-ia-pie">
              <button type="button" className="bd-boton bd-boton-primario" disabled={cargando || pedido.trim().length < 3} onClick={generar}>
                {cargando ? "Creando…" : "Crear"}
              </button>
            </div>
          )
        ) : undefined
      }
    >
      {!disponible ? (
        <p className="bd-ia-nota">La IA no está configurada en este servidor (falta la llave de DeepSeek).</p>
      ) : propuesta ? (
        <div className="bd-ia-propuesta" aria-label="Vista previa">
          {propuesta.map((b) => (
            <div key={b.id} className="bd-bloque" data-tipo={b.tipo}>
              <div className="bd-bloque-cuerpo">
                <BloqueVista bloque={b} editable={false} foco={null} onFocoAplicado={() => {}} onCambio={() => {}} onReemplazar={() => {}} onNuevoDespues={() => {}} onQuitar={() => {}} onSlash={() => {}} onIrA={() => {}} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bd-ia">
          <label className="bd-ia-etiqueta" htmlFor="bd-ia-pedido">
            ¿Qué quieres crear?
          </label>
          <textarea
            id="bd-ia-pedido"
            ref={campo}
            className="bd-ia-campo"
            rows={4}
            maxLength={1500}
            value={pedido}
            placeholder="Por ejemplo: una tabla comparando proveedores por precio, tiempo de entrega y calidad"
            onChange={(e) => setPedido(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void generar();
            }}
          />
          <div className="bd-ia-fichas" role="group" aria-label="Sugerencias">
            {SUGERENCIAS.map((s) => (
              <button
                key={s.etiqueta}
                type="button"
                className="xr-ficha-btn"
                onClick={() => {
                  setPedido(s.texto);
                  window.requestAnimationFrame(() => {
                    const el = campo.current;
                    if (!el) return;
                    el.focus();
                    el.setSelectionRange(s.texto.length, s.texto.length);
                  });
                }}
              >
                {s.etiqueta}
              </button>
            ))}
          </div>
          <label className="bd-ia-investigar">
            <input type="checkbox" checked={investigar} onChange={(e) => setInvestigar(e.target.checked)} />
            <span>
              Investigar en la web
              <small>Tarda más; úsalo para datos que la IA no sabe de memoria.</small>
            </span>
          </label>
          {cargando && (
            <div className="xr-cargando" aria-label="Creando">
              <span className="sk" />
              <span className="sk" />
              <span className="sk" />
            </div>
          )}
          {error && <p className="xr-error">{error}</p>}
        </div>
      )}
    </Sheet>
  );
}
