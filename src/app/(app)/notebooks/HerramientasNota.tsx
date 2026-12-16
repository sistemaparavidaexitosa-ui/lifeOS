"use client";
// Las herramientas de la nota, como en Notas del iPhone: «Aa» con los estilos
// (Título, Encabezado, Subencabezado, Cuerpo, Monoespaciado, Cita), las marcas
// B · I · U · S, las listas (viñetas, numerada, casillas) y deshacer/rehacer.
//
// DÓNDE VIVE (D-214, sobre D-156)
// Cinco barras atadas al teclado del iPhone fallaron (D-113, D-154, D-155):
// con el teclado abierto, Safari no deja una barra web a la vista sin que
// flote o salte. Esta no lo intenta. Va fija abajo, sobre la barra de
// navegación, y en pantallas táctiles se esconde MIENTRAS se escribe; al bajar
// el teclado («Listo» o deslizar) aparece y se aplica a la línea donde quedó
// el cursor. Es lo que hace «Aa» en Notas del iPhone: el panel de formato
// sustituye al teclado, no flota sobre él. Con ratón está siempre a la vista.
import { useEffect, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { BlockStyle, MarcaInline } from "@/lib/domain/notes/edit.ts";

const ESTILOS: { valor: BlockStyle; etiqueta: string; clase: string }[] = [
  { valor: "title", etiqueta: "Título", clase: "nb-ht-titulo" },
  { valor: "heading", etiqueta: "Encabezado", clase: "nb-ht-encabezado" },
  { valor: "subheading", etiqueta: "Subencabezado", clase: "nb-ht-sub" },
  { valor: "body", etiqueta: "Cuerpo", clase: "" },
  { valor: "mono", etiqueta: "Monoespaciado", clase: "nb-ht-mono" },
  { valor: "quote", etiqueta: "Cita", clase: "nb-ht-cita" }
];

const MARCAS: { valor: MarcaInline; etiqueta: string; titulo: string }[] = [
  { valor: "bold", etiqueta: "B", titulo: "Negrita" },
  { valor: "italic", etiqueta: "I", titulo: "Cursiva" },
  { valor: "underline", etiqueta: "U", titulo: "Subrayado" },
  { valor: "strike", etiqueta: "S", titulo: "Tachado" }
];

const LISTAS: { valor: BlockStyle; titulo: string; icono: React.ReactNode }[] = [
  {
    valor: "todo",
    titulo: "Lista de casillas",
    icono: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <circle cx="12" cy="12" r="8.5" />
        <path d="m8.5 12.2 2.4 2.4 4.8-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  },
  {
    valor: "bullets",
    titulo: "Viñetas",
    icono: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <circle cx="5" cy="7" r="1.2" fill="currentColor" stroke="none" />
        <circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" />
        <circle cx="5" cy="17" r="1.2" fill="currentColor" stroke="none" />
        <path d="M9.5 7h10M9.5 12h10M9.5 17h10" strokeLinecap="round" />
      </svg>
    )
  },
  {
    valor: "ordered",
    titulo: "Lista numerada",
    icono: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <text x="2.5" y="9" fontSize="6.5" fill="currentColor" stroke="none" fontWeight="600">1</text>
        <text x="2.5" y="15" fontSize="6.5" fill="currentColor" stroke="none" fontWeight="600">2</text>
        <text x="2.5" y="21" fontSize="6.5" fill="currentColor" stroke="none" fontWeight="600">3</text>
        <path d="M9.5 7h10M9.5 13h10M9.5 19h10" strokeLinecap="round" />
      </svg>
    )
  }
];

export default function HerramientasNota({
  estilo,
  marcasActivas,
  haySeleccion,
  onEstilo,
  onMarca,
  onDeshacer,
  onRehacer,
  puedeDeshacer,
  puedeRehacer,
  escribiendo
}: {
  estilo: BlockStyle;
  marcasActivas: MarcaInline[];
  /** Las marcas se aplican a lo seleccionado; sin selección se apagan. */
  haySeleccion: boolean;
  onEstilo: (estilo: BlockStyle) => void;
  onMarca: (marca: MarcaInline) => void;
  onDeshacer: () => void;
  onRehacer: () => void;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
  /** Una línea tiene el foco: en pantallas táctiles, el teclado está arriba. */
  escribiendo: boolean;
}) {
  const [panel, setPanel] = useState(false);
  // En <body>: dentro de la página, un contenedor con `transform` convertía el
  // `position: fixed` en relativo a él y la barra quedaba a media nota.
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  // Nunca robar el foco ni la selección al texto: sin esto, con ratón, la
  // selección se deshace al pulsar y no queda nada a lo que aplicar la marca.
  const sinRobarFoco = (e: PointerEvent) => e.preventDefault();
  const estiloDelPanel: BlockStyle = estilo === "bullets" || estilo === "ordered" || estilo === "todo" ? "body" : estilo;

  if (!montado) return null;
  return createPortal(
    <div className="nb-herramientas" data-escribiendo={escribiendo || undefined} role="toolbar" aria-label="Formato de la nota">
      {panel && (
        <div className="nb-ht-panel" role="group" aria-label="Estilo del párrafo">
          <div className="nb-ht-estilos">
            {ESTILOS.map((e) => (
              <button
                key={e.valor}
                type="button"
                className={`nb-ht-estilo ${e.clase}`}
                aria-pressed={estiloDelPanel === e.valor}
                onPointerDown={sinRobarFoco}
                onClick={() => onEstilo(e.valor)}
              >
                {e.etiqueta}
              </button>
            ))}
          </div>
          <div className="nb-ht-fila">
            <div className="nb-ht-grupo">
              {MARCAS.map((m) => (
                <button
                  key={m.valor}
                  type="button"
                  title={haySeleccion ? m.titulo : `${m.titulo}: selecciona texto primero`}
                  className={`nb-ht-btn nb-ht-${m.valor}`}
                  aria-pressed={marcasActivas.includes(m.valor)}
                  disabled={!haySeleccion}
                  onPointerDown={sinRobarFoco}
                  onClick={() => onMarca(m.valor)}
                >
                  {m.etiqueta}
                </button>
              ))}
            </div>
            <div className="nb-ht-grupo">
              {LISTAS.map((l) => (
                <button
                  key={l.valor}
                  type="button"
                  title={l.titulo}
                  aria-label={l.titulo}
                  className="nb-ht-btn"
                  aria-pressed={estilo === l.valor}
                  onPointerDown={sinRobarFoco}
                  onClick={() => onEstilo(l.valor)}
                >
                  {l.icono}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="nb-ht-barra">
        <button
          type="button"
          className="nb-ht-btn nb-ht-aa"
          aria-pressed={panel}
          aria-label="Formato"
          title="Formato"
          onPointerDown={sinRobarFoco}
          onClick={() => setPanel((v) => !v)}
        >
          Aa
        </button>
        {LISTAS.map((l) => (
          <button
            key={l.valor}
            type="button"
            title={l.titulo}
            aria-label={l.titulo}
            className="nb-ht-btn"
            aria-pressed={estilo === l.valor}
            onPointerDown={sinRobarFoco}
            onClick={() => onEstilo(l.valor)}
          >
            {l.icono}
          </button>
        ))}
        <span className="nb-ht-sep" aria-hidden />
        <button type="button" className="nb-ht-btn" title="Deshacer" aria-label="Deshacer" disabled={!puedeDeshacer} onPointerDown={sinRobarFoco} onClick={onDeshacer}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9 7 4.5 11.5 9 16" />
            <path d="M5 11.5h9a5 5 0 0 1 0 10h-2" />
          </svg>
        </button>
        <button type="button" className="nb-ht-btn" title="Rehacer" aria-label="Rehacer" disabled={!puedeRehacer} onPointerDown={sinRobarFoco} onClick={onRehacer}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m15 7 4.5 4.5L15 16" />
            <path d="M19 11.5h-9a5 5 0 0 0 0 10h2" />
          </svg>
        </button>
      </div>
    </div>,
    document.body
  );
}
