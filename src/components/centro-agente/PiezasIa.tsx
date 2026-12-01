"use client";

// Las piezas de la IA del Centro sobre DeepSeek (spec 2026-11-30): la línea de
// una acción (Deshacer / Hazlo / No), las propuestas del coach, las tarjetas
// fijadas y el historial con la confianza B → A.

import { useEffect, useState } from "react";
import RuntimeScreen from "@/components/centro-runtime/RuntimeScreen";
import { acceptProposal, dismissProposal } from "@/lib/coach/actions";
import type { AnySection } from "@/lib/domain/centro/runtime/types.ts";

export interface AccionIa {
  id: string;
  tabla: string;
  operacion: "crear" | "editar" | "borrar";
  estado: "hecha" | "pendiente" | "deshecha" | "rechazada" | "caducada" | "fallida";
  resumen: string;
  filaId: string | null;
}

export interface PropuestaCoach {
  id: string;
  titulo: string;
  detalle: string;
  tipo: string;
}

const ESTADO: Record<AccionIa["estado"], string> = {
  hecha: "",
  pendiente: "Pendiente",
  deshecha: "Deshecha",
  rechazada: "Descartada",
  caducada: "Caducada",
  fallida: "Falló"
};

export function LineaDeAccion({ accion, onCambio }: { accion: AccionIa; onCambio: (a: AccionIa) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function hacer(op: "deshacer" | "aprobar" | "rechazar") {
    setOcupado(true);
    setError(null);
    try {
      const r = await fetch("/api/centro/accion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: accion.id, op }) });
      const j = (await r.json().catch(() => null)) as { ok: boolean; accion?: AccionIa; reason?: string } | null;
      if (j?.ok && j.accion) onCambio(j.accion);
      else setError(j?.reason ?? "No se pudo.");
    } catch {
      setError("No se pudo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className={`ia-accion ia-accion-${accion.estado}`}>
      <span className="ia-accion-texto">
        {accion.resumen}
        {ESTADO[accion.estado] && <span className="ia-accion-estado"> · {ESTADO[accion.estado]}</span>}
      </span>
      {accion.estado === "hecha" && (
        <button type="button" className="ia-boton" disabled={ocupado} onClick={() => void hacer("deshacer")}>
          Deshacer
        </button>
      )}
      {accion.estado === "pendiente" && (
        <span className="ia-botones">
          <button type="button" className="ia-boton ia-boton-fuerte" disabled={ocupado} onClick={() => void hacer("aprobar")}>
            Hazlo
          </button>
          <button type="button" className="ia-boton" disabled={ocupado} onClick={() => void hacer("rechazar")}>
            No
          </button>
        </span>
      )}
      {error && <span className="ia-error">{error}</span>}
    </div>
  );
}

export function PropuestasDelCoach({ propuestas, workspaceId }: { propuestas: PropuestaCoach[]; workspaceId: string | null }) {
  const [estado, setEstado] = useState<Record<string, string>>({});
  if (!propuestas.length) return null;
  return (
    <div className="ia-propuestas">
      {propuestas.map((p) => (
        <div key={p.id} className="ia-accion">
          <span className="ia-accion-texto">
            <strong>{p.titulo}</strong>
            {p.detalle && <span className="ia-accion-estado"> · {p.detalle}</span>}
          </span>
          {estado[p.id] ? (
            <span className="ia-accion-estado">{estado[p.id]}</span>
          ) : (
            <span className="ia-botones">
              <button
                type="button"
                className="ia-boton ia-boton-fuerte"
                onClick={() =>
                  void acceptProposal(p.id, workspaceId).then((r) => setEstado((e) => ({ ...e, [p.id]: r.ok ? "Hecho" : (r.reason ?? "No se pudo") })))
                }>
                Hazlo
              </button>
              <button type="button" className="ia-boton" onClick={() => void dismissProposal(p.id).then(() => setEstado((e) => ({ ...e, [p.id]: "Descartada" })))}>
                No
              </button>
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export function TarjetasFijadas({ tarjetas, onIrA, onQuitada }: { tarjetas: AnySection[]; onIrA: () => void; onQuitada: (id: string) => void }) {
  if (!tarjetas.length) return null;
  return (
    <section className="ia-tarjetas" aria-label="Tarjetas fijadas">
      {tarjetas.map((t) => {
        const id = t.id.replace(/^tarjeta-/, "");
        return (
          <div key={t.id} className="ia-tarjeta">
            <button
              type="button"
              className="ia-tarjeta-quitar"
              aria-label={`Quitar ${t.title ?? "tarjeta"}`}
              onClick={() =>
                void fetch("/api/centro/tarjetas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).then((r) => {
                  if (r.ok) onQuitada(t.id);
                })
              }>
              ×
            </button>
            <RuntimeScreen
              screen={{
                id: t.id,
                intent: "libre",
                title: t.title ?? "Tarjeta",
                layout: { densidad: "aireada" },
                sections: [t],
                actions: [],
                refreshPolicy: { tipo: "alAbrir" },
                permissions: { lectura: true, escritura: false }
              }}
              onNavegar={onIrA}
            />
          </div>
        );
      })}
    </section>
  );
}

export function HistorialIa({ onCerrar }: { onCerrar: () => void }) {
  const [datos, setDatos] = useState<{ acciones: (AccionIa & { createdAt: string })[]; confianza: { tipo: string; aprobaciones_seguidas: number; directo: boolean }[] } | null>(null);

  function cargar() {
    void fetch("/api/centro/confianza")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setDatos(j ?? { acciones: [], confianza: [] }));
  }
  useEffect(cargar, []);

  return (
    <section className="ia-historial" aria-label="Historial de la IA">
      <header className="ia-historial-cabecera">
        <strong>Lo que hizo la IA</strong>
        <button type="button" className="ia-boton" onClick={onCerrar}>
          Cerrar
        </button>
      </header>
      {!datos && <p className="ia-accion-estado">Cargando…</p>}
      {datos && datos.confianza.length > 0 && (
        <>
          <p className="ia-historial-sub">Confianza por tipo de acción (con 5 aprobaciones seguidas, lo hace sola)</p>
          {datos.confianza.map((c) => (
            <div key={c.tipo} className="ia-accion">
              <span className="ia-accion-texto">
                {c.tipo} · {c.directo ? "lo hace sola" : `${c.aprobaciones_seguidas}/5`}
              </span>
              {c.directo && (
                <button
                  type="button"
                  className="ia-boton"
                  onClick={() =>
                    void fetch("/api/centro/confianza", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tipo: c.tipo }) }).then(cargar)
                  }>
                  Que vuelva a preguntar
                </button>
              )}
            </div>
          ))}
        </>
      )}
      {datos && (
        <>
          <p className="ia-historial-sub">Acciones recientes</p>
          {datos.acciones.length === 0 && <p className="ia-accion-estado">Todavía no ha hecho nada.</p>}
          {datos.acciones.map((a) => (
            <LineaDeAccion key={a.id} accion={a} onCambio={() => cargar()} />
          ))}
        </>
      )}
    </section>
  );
}
