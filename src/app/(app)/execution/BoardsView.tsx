"use client";

// La vista «Boards» de un proyecto (D-215): las páginas de trabajo, como
// tarjetas. Un board nace siempre desde una tarea (su hoja → «Crear board»);
// por eso la vista vacía explica ese camino en vez de ofrecer un botón que
// crearía un board huérfano.

import Link from "next/link";
import type { BoardTask, ResumenBoard } from "./board-types";
import { IconoEstado } from "./ui/iconos";

function haceCuanto(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.round(ms / 60000);
  if (min < 1) return "Ahora";
  if (min < 60) return `Hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Hace ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return d === 1 ? "Ayer" : `Hace ${d} días`;
  return new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
}

export default function BoardsView({
  boards,
  tasks,
  onAbrirTarea
}: {
  boards: ResumenBoard[];
  tasks: BoardTask[];
  onAbrirTarea: (id: string) => void;
}) {
  if (!boards.length) {
    return (
      <div className="xr-boards-vacio">
        <span className="xr-board-icono xr-board-icono-grande" aria-hidden>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
            <path d="M7.5 8.5h9M7.5 12h9M7.5 15.5h5" />
          </svg>
        </span>
        <h2>Aún no hay boards</h2>
        <p>
          Un board es la página de trabajo de una tarea: texto, listas, tablas y gráficas, y la IA te ayuda a armarlo. Abre una tarea y toca{" "}
          <b>Crear board</b>.
        </p>
      </div>
    );
  }

  return (
    <ul className="xr-boards" aria-label="Boards del proyecto">
      {boards.map((b) => {
        const tarea = b.taskId ? tasks.find((t) => t.id === b.taskId) : undefined;
        return (
          <li key={b.id} className="xr-board-tarjeta">
            <Link href={`/execution/boards/${b.id}`} className="xr-board-enlace">
              <span className="xr-board-titulo">{b.titulo}</span>
              <span className="xr-board-previa">{b.vistaPrevia || "Vacío"}</span>
              <span className="xr-board-pie" suppressHydrationWarning>
                {haceCuanto(b.actualizado)} · {b.bloques} {b.bloques === 1 ? "bloque" : "bloques"}
              </span>
            </Link>
            {tarea ? (
              <button type="button" className="xr-board-tarea" onClick={() => onAbrirTarea(tarea.id)}>
                <IconoEstado estado={tarea.status} size={14} />
                <span>{tarea.title}</span>
              </button>
            ) : (
              <span className="xr-board-tarea xr-board-tarea-sin">Sin tarea</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
