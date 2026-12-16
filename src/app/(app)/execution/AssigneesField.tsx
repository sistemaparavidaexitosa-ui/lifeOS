"use client";

// Responsables de una tarea, dentro de la hoja. Como en Ajustes del iPhone:
// una fila por persona y tocar la marca o la quita. Se guarda en el mismo
// toque; antes había casillas y un botón «Guardar responsables» que era fácil
// no pulsar.

import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui";
import { setTaskAssignees } from "./task-detail-actions";
import { aviso } from "./ui/avisos";
import { Marca } from "./ui/iconos";

export default function AssigneesField({
  taskId,
  members,
  selected,
  onSaved
}: {
  taskId: string;
  members: string[];
  selected: string[];
  onSaved: () => void;
}) {
  const [elegidos, setElegidos] = useState<string[]>(selected);
  useEffect(() => setElegidos(selected), [selected]);

  if (!members.length) return null;

  async function alternar(nombre: string) {
    const previo = elegidos;
    const siguiente = previo.includes(nombre) ? previo.filter((x) => x !== nombre) : [...previo, nombre];
    setElegidos(siguiente);
    try {
      await setTaskAssignees(taskId, siguiente);
      onSaved();
    } catch (e) {
      setElegidos(previo);
      aviso({ tono: "error", mensaje: "No se guardaron los responsables", detalle: e instanceof Error ? e.message : undefined });
    }
  }

  return (
    <>
      <h3 className="xr-etiqueta">Responsables</h3>
      <ul className="xr-ajustes">
        {members.map((m) => {
          const activo = elegidos.includes(m);
          return (
            <li key={m}>
              <button type="button" className="xr-ajuste" aria-pressed={activo} onClick={() => void alternar(m)}>
                <Avatar name={m} size={26} />
                <span className="xr-ajuste-texto">{m}</span>
                {activo && <Marca />}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
