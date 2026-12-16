"use client";

import { useEffect, useRef, useState } from "react";
import RuntimeScreen from "@/components/centro-runtime/RuntimeScreen";
import { ContextoDelAgente } from "@/components/centro-runtime/contexto";
import { registrarChip } from "@/lib/centro/agente/eventos";
import { abrirFoco, atraparFoco } from "@/lib/dom/ritual-focus.ts";
import { agregar, historialParaModelo, type Turno } from "@/lib/domain/centro/agente/hilo.ts";
import type { Screen } from "@/lib/domain/centro/runtime/types.ts";
import { startRitual } from "@/lib/ritual/actions";
import { IconClose } from "@/components/icons";
import { MARCA_DE_FILA } from "@/lib/domain/centro/interprete/analizar.ts";
import Composer from "./Composer";
import { BloquesEsqueleto } from "./CentroEsqueleto";
import { HistorialIa, LineaDeAccion, PropuestasDelCoach, TarjetasFijadas, type AccionIa, type PropuestaCoach } from "./PiezasIa";
import type { AnySection } from "@/lib/domain/centro/runtime/types.ts";
import type { InicioCentro } from "@/lib/centro/inicio";

/** Lo que la IA de DeepSeek añade a un turno (spec 2026-11-30). */
interface ExtraIa {
  tipo: "chat" | "coach" | "desarrollador";
  acciones: AccionIa[];
  propuestas: PropuestaCoach[];
}

interface MensajeIa {
  id: string;
  rol: "persona" | "agente";
  tipo: ExtraIa["tipo"];
  texto: string;
  secciones: AnySection[];
  acciones: AccionIa[];
  propuestas: PropuestaCoach[];
}

const LIMITE_MS = 45_000;

/** El turno «Hoy». NUNCA una pantalla en blanco: si no llegó, lo dice en una línea. */
function turnoHoy(screen: Screen | null): Turno {
  return screen
    ? { id: "hoy", rol: "agente", texto: "", secciones: screen.sections }
    : { id: "hoy", rol: "agente", texto: "No pude preparar tu día ahora. Pregúntame lo que necesites.", secciones: [] };
}

/** El estado de arranque a partir de lo que trajo el servidor (D-211). */
function estadoInicial(i: InicioCentro) {
  const guardados = (i.ia?.hilo ?? []) as unknown as MensajeIa[];
  return {
    hilo: [turnoHoy(i.screen)] as Turno[],
    // La conversación de antes no se pinta al abrir: el Centro abre limpio,
    // con «Hoy». Se guarda aparte y se ve solo con «Historial». El modelo sí
    // la sigue recibiendo, para no perder el hilo de lo hablado.
    anteriores: guardados.map((m) => ({ id: m.id, rol: m.rol, texto: m.texto, secciones: m.secciones })) as Turno[],
    extras: Object.fromEntries(guardados.map((m) => [m.id, { tipo: m.tipo, acciones: m.acciones, propuestas: m.propuestas }])) as Record<string, ExtraIa>,
    tarjetas: (i.ia?.tarjetas ?? []) as AnySection[],
    ia: Boolean(i.ia),
    chips: i.chips
  };
}

/**
 * El Centro como agente de interfaz (D-194).
 *
 * UNA CONVERSACIÓN, NO UN PANEL. Abre con «Hoy» y cada cosa que se escribe
 * añade un turno: texto + los bloques que el agente eligió, pintados por el
 * mismo renderer de la Fase 1. Nada del armazón viejo se monta aquí.
 */
export default function CentroAgente({
  onCerrar,
  onIrA,
  workspaceId,
  // No se usa todavía: nada en esta superficie formatea fecha ni moneda por su
  // cuenta —lo que llega en `screen` ya viene formateado—, pero el contrato
  // con `RitualHost` lo pasa igual que a `CentroPremium`.
  locale: _locale,
  matutino = false,
  onMatutinoRegistrado,
  inicial = null,
  entrada = "animada"
}: {
  onCerrar: () => void;
  onIrA: () => void;
  workspaceId: string | null;
  locale: string;
  /**
   * T3: el Centro reemplazó al arranque guiado de hoy. Marca «visto hoy» UNA
   * vez, igual que hacía `RitualHost` con `startRitual` — si no, el arranque
   * viejo (o este mismo camino) volvería a dispararse en la próxima carga.
   */
  matutino?: boolean;
  /**
   * Avisa a `RitualHost` para que apague `matutino` en cuanto este montaje lo
   * usó (fix de revisión, ronda 1). Sin esto, cerrar el Centro y reabrirlo con
   * el botón o el evento de abrir el centro monta OTRO `CentroAgente` que
   * seguiría viendo `matutino=true` y volvería a llamar `startRitual`: el
   * `upsert` de `ritual_runs` es idempotente, pero el `insert` en `audit_log`
   * no — cada reapertura sumaría una fila más por algo que solo pasó una vez.
   */
  onMatutinoRegistrado?: () => void;
  /**
   * D-211: lo que el layout ya cargó en el servidor. Con esto el Centro se
   * pinta completo en el primer HTML y no pide nada. Sin esto (abierto con el
   * botón), UN solo `fetch` a `/api/centro/inicio`.
   */
  inicial?: InicioCentro | null;
  /** «fija» cuando reemplaza al esqueleto del primer HTML: no debe volver a entrar animado. */
  entrada?: "animada" | "fija";
}) {
  const [arranque] = useState(() => (inicial ? estadoInicial(inicial) : null));
  const [hilo, setHilo] = useState<Turno[]>(() => arranque?.hilo ?? []);
  const [anteriores, setAnteriores] = useState<Turno[]>(() => arranque?.anteriores ?? []);
  const [cargandoHoy, setCargandoHoy] = useState(!arranque);
  const [pensando, setPensando] = useState(false);
  const [chips, setChips] = useState<{ id: string; texto: string }[]>(() => arranque?.chips ?? []);
  // La hoja del «+» vive aquí y no en el compositor: Escape la cierra a ELLA
  // primero, en vez de cerrar el Centro y perder la conversación.
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const finRef = useRef<HTMLDivElement | null>(null);
  // Fix ronda 1: las secciones (confirmación, «No es esto», chips) llaman a
  // `enviar` sin ver `ocupado` — sin esto, un clic durante un turno en vuelo
  // abriría un segundo turno concurrente.
  const enVuelo = useRef(false);
  // Spec 2026-11-30: con la IA de DeepSeek, el hilo viene del servidor.
  const [ia, setIa] = useState(() => arranque?.ia ?? false);
  const [extras, setExtras] = useState<Record<string, ExtraIa>>(() => arranque?.extras ?? {});
  const [tarjetas, setTarjetas] = useState<AnySection[]>(() => arranque?.tarjetas ?? []);
  const [historialAbierto, setHistorialAbierto] = useState(false);

  // D-211: UN viaje, y solo si el servidor no lo trajo ya.
  useEffect(() => {
    if (arranque) return;
    let vivo = true;
    void fetch("/api/centro/inicio")
      .then((r) => (r.ok ? (r.json() as Promise<InicioCentro>) : null))
      .catch(() => null)
      .then((r) => {
        if (!vivo) return;
        setCargandoHoy(false);
        const e = estadoInicial(r ?? { screen: null, chips: [], ia: null });
        setIa(e.ia);
        setTarjetas(e.tarjetas);
        setChips(e.chips);
        setExtras((x) => ({ ...e.extras, ...x }));
        // «Hoy» y lo guardado van PRIMERO, sin borrar lo que la persona haya
        // escrito mientras tanto.
        setHilo((h) => [...e.hilo, ...h.filter((t) => t.id !== "hoy")]);
        setAnteriores(e.anteriores);
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una sola vez al montar.
  }, []);

  function cambiarAccion(turnoId: string, a: AccionIa) {
    setExtras((x) => {
      const e = x[turnoId];
      if (!e) return x;
      return { ...x, [turnoId]: { ...e, acciones: e.acciones.map((y) => (y.id === a.id ? a : y)) } };
    });
  }

  useEffect(() => {
    const el = shellRef.current;
    return el ? abrirFoco(el) : undefined;
  }, []);

  // T3: UNA sola vez al montar. `startRitual` hace upsert en `ritual_runs` —lo
  // mismo que escribía el overlay viejo al abrir— así que el arranque de hoy
  // queda «visto» aunque quien lo vio haya sido el Centro. Es un efecto
  // secundario opcional: si falla, la conversación sigue igual y solo se avisa
  // en consola, como ya hacía `RitualHost` con las demás acciones del ritual.
  //
  // `onMatutinoRegistrado` se llama YA, síncrono con el montaje —no dentro del
  // `.then()`—: lo que apaga es «este Centro ya reclamó su turno de mañana»,
  // no «el registro tuvo éxito». Si esperara al resultado, cerrar el Centro
  // rápido y reabrirlo antes de que la Server Action responda montaría un
  // segundo `CentroAgente` que también viera `matutino=true`.
  useEffect(() => {
    if (!matutino) return;
    onMatutinoRegistrado?.();
    void startRitual(1).then((r) => {
      if (!r.ok) console.warn(`[centro-agente] startRitual: ${r.reason}`);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una sola vez al montar, por diseño.
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (hojaAbierta) setHojaAbierta(false);
        else onCerrar();
        return;
      }
      if (shellRef.current) atraparFoco(shellRef.current, e);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCerrar, hojaAbierta]);

  // Mismo criterio que CentroPremium: la app de debajo deja de alcanzarse.
  useEffect(() => {
    const main = document.querySelector<HTMLElement>("body > div");
    if (!main) return;
    main.setAttribute("inert", "");
    const previo = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      main.removeAttribute("inert");
      document.body.style.overflow = previo;
    };
  }, []);

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [hilo, pensando]);

  async function enviar(texto: string, modo?: "ia") {
    if (enVuelo.current) return;
    enVuelo.current = true;
    const pregunta: Turno = { id: `p${Date.now()}`, rol: "persona", texto, secciones: [] };
    const historial = historialParaModelo([...anteriores, ...hilo.filter((t) => t.id !== "hoy")]);
    setHilo((h) => agregar(h, pregunta));
    setPensando(true);
    try {
      const res = await fetch("/api/centro/turno", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ texto, historial, ...(modo ? { modo } : {}) }),
        signal: AbortSignal.timeout(LIMITE_MS)
      });
      const r = res.ok ? ((await res.json()) as { turno?: { id: string; texto: string; secciones: Turno["secciones"]; accionesIa?: AccionIa[] } }) : null;
      const t = r?.turno;
      if (t?.accionesIa?.length) {
        const acciones = t.accionesIa;
        setExtras((x) => ({ ...x, [t.id]: { tipo: "chat", acciones, propuestas: [] } }));
      }
      setHilo((h) =>
        agregar(
          h,
          t
            ? { id: t.id, rol: "agente", texto: t.texto, secciones: t.secciones }
            : { id: `e${Date.now()}`, rol: "agente", texto: "No pude pensar esto ahora; inténtalo de nuevo.", secciones: [] }
        )
      );
    } catch (e) {
      // `AbortSignal.timeout` lanza un `TimeoutError`: solo ESE caso es
      // «tardó demasiado». Cualquier otro fallo (red, JSON) es «no pude
      // pensar», que es lo mismo que dice el `!t` de arriba.
      const texto =
        e instanceof DOMException && e.name === "TimeoutError"
          ? "Tardó demasiado. Inténtalo de nuevo."
          : "No pude pensar esto ahora; inténtalo de nuevo.";
      setHilo((h) => agregar(h, { id: `e${Date.now()}`, rol: "agente", texto, secciones: [] }));
    } finally {
      setPensando(false);
      enVuelo.current = false;
    }
  }

  function enfocar() {
    shellRef.current?.querySelector<HTMLTextAreaElement>(".ag-campo")?.focus();
  }

  return (
    <ContextoDelAgente.Provider value={{ workspaceId, enviar, enfocar, ocupado: pensando }}>
      <div ref={shellRef} className={`ag-shell${entrada === "animada" ? " ag-entra" : ""}`} role="dialog" aria-modal="true" aria-label="Centro">
        <header className="ag-cabecera">
          <span className="ag-logo">
            <span className="ag-logo-marca" aria-hidden>
              ✓
            </span>
            LifeOS
          </span>
          {(ia || anteriores.length > 0) && (
            <button
              type="button"
              className="ia-boton"
              onClick={() => {
                setHistorialAbierto((v) => !v);
                shellRef.current?.querySelector(".ag-hilo")?.scrollTo({ top: 0, behavior: "smooth" });
              }}
              aria-expanded={historialAbierto}>
              {historialAbierto ? "Ocultar historial" : "Historial"}
            </button>
          )}
          <button className="ag-cerrar" onClick={onCerrar} aria-label="Cerrar el centro">
            <IconClose width={20} height={20} />
          </button>
        </header>

        <main className="ag-hilo" aria-live="polite">
          {cargandoHoy && (
            <div className="ag-cargando" role="status" aria-label="Cargando">
              <BloquesEsqueleto />
            </div>
          )}
          {historialAbierto && (
            <>
              {ia && <HistorialIa onCerrar={() => setHistorialAbierto(false)} />}
              <p className="ia-historial-sub ag-historial-titulo">
                {anteriores.length ? "Conversación anterior" : "Todavía no hay conversación anterior."}
              </p>
            </>
          )}
          {!hilo.some((t) => t.id === "hoy") && <TarjetasFijadas tarjetas={tarjetas} onIrA={onIrA} onQuitada={(id) => setTarjetas((ts) => ts.filter((x) => x.id !== id))} />}
          {(historialAbierto ? [...anteriores, ...hilo] : hilo).map((t) =>
            t.rol === "persona" ? (
              <p key={t.id} className="ag-burbuja">
                {/* D-205: la marca `#<uuid>` de una opción elegida es para el intérprete, no para leerla. */}
                {t.texto.replace(MARCA_DE_FILA, "")}
              </p>
            ) : (
              <section key={t.id} className={`ag-turno${extras[t.id]?.tipo && extras[t.id]?.tipo !== "chat" ? ` ia-turno-${extras[t.id]?.tipo}` : ""}`}>
                {extras[t.id]?.tipo === "coach" && <span className="ia-etiqueta">Coach</span>}
                {extras[t.id]?.tipo === "desarrollador" && <span className="ia-etiqueta">Para el desarrollador</span>}
                {t.texto && (
                  <p className="ag-respuesta">
                    <span className="ag-logo-marca" aria-hidden>
                      ✓
                    </span>
                    {t.texto}
                  </p>
                )}
                {t.secciones.length > 0 && (
                  <RuntimeScreen
                    screen={{
                      id: t.id,
                      intent: t.id === "hoy" ? "hoy" : "libre",
                      title: "Centro",
                      layout: { densidad: "aireada" },
                      sections: t.secciones,
                      actions: [],
                      refreshPolicy: { tipo: "alAbrir" },
                      permissions: { lectura: true, escritura: false }
                    }}
                    onNavegar={onIrA}
                  />
                )}
                {extras[t.id]?.acciones.map((a) => (
                  <LineaDeAccion key={a.id} accion={a} onCambio={(n) => cambiarAccion(t.id, n)} />
                ))}
                {extras[t.id] && <PropuestasDelCoach propuestas={extras[t.id]!.propuestas} workspaceId={workspaceId} />}
                {t.id === "hoy" && <TarjetasFijadas tarjetas={tarjetas} onIrA={onIrA} onQuitada={(id) => setTarjetas((ts) => ts.filter((x) => x.id !== id))} />}
              </section>
            )
          )}
          {chips.length > 0 && !hilo.some((t) => t.rol === "persona") && !pensando && (
            <div className="ag-chips" aria-label="Cosas que puedo hacer">
              {chips.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="ag-chip"
                  onClick={() => {
                    void registrarChip(c.id);
                    void enviar(c.texto);
                  }}>
                  {c.texto}
                </button>
              ))}
            </div>
          )}
          {pensando && (
            <p className="ag-respuesta ag-pensando">
              <span className="ag-logo-marca" aria-hidden>
                ✓
              </span>
              Pensando…
            </p>
          )}
          <div ref={finRef} />
        </main>

        <Composer
          onEnviar={enviar}
          ocupado={pensando}
          workspaceId={workspaceId}
          onIrA={onIrA}
          hojaAbierta={hojaAbierta}
          onHoja={setHojaAbierta}
        />
      </div>
    </ContextoDelAgente.Provider>
  );
}
