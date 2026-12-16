"use client";

// Dependencias de una tarea, dentro de la hoja. Se ven las elegidas; «Elegir»
// despliega el resto del proyecto. Se guarda en el mismo toque, como los
// responsables (antes: casillas y un botón «Guardar dependencias»).

import { useEffect, useState } from "react";
import type { TaskStatus } from "@/lib/domain/types.ts";
import { setTaskDeps } from "./task-detail-actions";
import { aviso } from "./ui/avisos";
import { Chevron, IconoEstado, Marca } from "./ui/iconos";
import { STATUS_META } from "./status-meta";

export default function DepsField({
  taskId,
  candidates,
  selected,
  onSaved
}: {
  taskId: string;
  candidates: { id: string; title: string; status: string }[];
  selected: string[];
  onSaved: () => void;
}) {
  const [elegidas, setElegidas] = useState<string[]>(selected);
  const [abierto, setAbierto] = useState(false);
  useEffect(() => setElegidas(selected), [selected]);

  async function alternar(id: string) {
    const previo = elegidas;
    const siguiente = previo.includes(id) ? previo.filter((x) => x !== id) : [...previo, id];
    setElegidas(siguiente);
    try {
      await setTaskDeps(taskId, siguiente);
      onSaved();
    } catch (e) {
      setElegidas(previo);
      aviso({ tono: "error", mensaje: "No se guardaron las dependencias", detalle: e instanceof Error ? e.message : undefined });
    }
  }

  const visibles = abierto ? candidates : candidates.filter((c) => elegidas.includes(c.id));

  return (
    <>
      <h3 className="xr-etiqueta">
        Depende de
        {elegidas.length > 0 && <span className="xr-etiqueta-cuenta">{elegidas.length}</span>}
      </h3>
      <ul className="xr-ajustes">
        {visibles.map((t) => {
          const activo = elegidas.includes(t.id);
          const estado = (STATUS_META[t.status as TaskStatus] ? t.status : "Pending") as TaskStatus;
          return (
            <li key={t.id}>
              <button type="button" className="xr-ajuste" aria-pressed={activo} onClick={() => void alternar(t.id)}>
                <IconoEstado estado={estado} size={16} />
                <span className="xr-ajuste-texto">{t.title}</span>
                {activo && <Marca />}
              </button>
            </li>
          );
        })}
        <li>
          <button type="button" className="xr-ajuste xr-ajuste-suave" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
            <span className="xr-ajuste-texto">{abierto ? "Listo" : elegidas.length ? "Cambiar" : "Elegir tareas de las que depende"}</span>
            <Chevron abierto={abierto} />
          </button>
        </li>
      </ul>
      <p className="xr-ayuda">No se puede completar mientras alguna siga abierta.</p>
    </>
  );
}
