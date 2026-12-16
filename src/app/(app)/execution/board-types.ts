// Tipos compartidos por TODAS las vistas del tablero (Tablero, Kanban,
// Tabla, Timeline) y por BoardShell, que es quien mantiene el estado.
//
// Antes cada vista definía su propia interfaz (MondayTask, KanbanTask,
// TableTask, TreeNodeTask) con subconjuntos distintos de las mismas
// columnas, y page.tsx mapeaba la fila de Supabase 4 veces. Ahora hay UN
// solo modelo de tarea de tablero y las vistas son funciones de ese modelo.
import type { BoardTaskLike } from "@/lib/domain/board.ts";
import type { TaskStatus, Priority } from "@/lib/domain/types.ts";

export interface BoardTask extends BoardTaskLike {
  est: number;
}

export interface BoardGroup {
  id: string;
  name: string;
  color: string;
  position: number;
}

export type ExecutionView = "lista" | "board" | "kanban" | "table" | "timeline" | "hilo" | "boards";

export const VIEW_LABELS: Record<ExecutionView, { label: string }> = {
  lista: { label: "Lista" },
  board: { label: "Grupos" },
  kanban: { label: "Tablero" },
  table: { label: "Tabla" },
  timeline: { label: "Calendario" },
  hilo: { label: "Hilo" },
  boards: { label: "Boards" }
};

export function isExecutionView(value: string | undefined): value is ExecutionView {
  return value === "lista" || value === "board" || value === "kanban" || value === "table" || value === "timeline" || value === "hilo" || value === "boards";
}

/**
 * Las vistas del tablero, sin el hilo.
 *
 * «Hilo» solo tiene sentido donde hay alguien más: en el espacio personal no
 * hay a quién mencionar ni con quién conversar. Se ofrece una lista y no se
 * recorren las claves de VIEW_LABELS para que esa condición viva en UN sitio
 * —quien monta el tablero— y no repartida por la barra de pestañas.
 */
// Rediseño: Lista, Tablero y Calendario (la línea de tiempo, para planear un
// proyecto con fechas). Grupos y Tabla siguen existiendo para los enlaces
// viejos (?view=), pero ya no se ofrecen.
export const VIEWS_SIN_HILO: ExecutionView[] = ["lista", "kanban", "timeline", "boards"];
export const VIEWS_CON_HILO: ExecutionView[] = [...VIEWS_SIN_HILO, "hilo"];

/** Destino de un arrastre: grupo y/o padre nuevos para la tarea movida. */
export interface MoveTarget {
  groupId: string | null;
  parentTaskId: string | null;
}

/**
 * Handlers que BoardShell entrega a las vistas. Todas las vistas mutan el
 * MISMO estado a través de esta interfaz — por eso cambiar de vista nunca
 * pierde un cambio ni exige recargar.
 */
export interface BoardApi {
  projectId: string;
  /** "Hoy" en la zona horaria del perfil (viene del servidor, ver page.tsx). */
  today: string;
  members: string[];
  assigneesByTask: Record<string, string[]>;
  commentCountByTask: Record<string, number>;
  groups: BoardGroup[];
  /** false cuando la migración 0021 aún no está aplicada: el orden manual se desactiva. */
  orderingEnabled: boolean;
  selected: Set<string>;
  toggleSelected: (id: string, selected?: boolean) => void;
  selectMany: (ids: string[], selected: boolean) => void;
  clearSelection: () => void;
  patchTask: (id: string, patch: Partial<BoardTask>) => void;
  setStatus: (id: string, status: TaskStatus) => void;
  /**
   * Cambio de estado con «Deshacer»: se ve al instante y se guarda a los
   * pocos segundos, salvo que la persona se arrepienta (BoardShell).
   */
  cambiarEstado: (id: string, to: TaskStatus) => void;
  /** El toque en el círculo: el siguiente paso del camino feliz (avance.ts). */
  avanzar: (id: string) => void;
  /**
   * Tareas con un cambio de estado todavía sin guardar, con el estado que
   * tenían antes. La lista las deja en su sitio mientras tanto: que una fila
   * salte de grupo bajo el dedo justo al marcarla es lo que hace dudar de si
   * el toque contó.
   */
  retenidas: Map<string, TaskStatus>;
  setPriority: (id: string, priority: Priority, urgent: boolean) => void;
  setAssignees: (id: string, names: string[]) => void;
  taskCreated: (task: BoardTask) => void;
  deleteTask: (id: string) => void;
  /** Mueve una tarea de grupo/padre y persiste el nuevo orden de la lista destino. */
  moveTask: (taskId: string, target: MoveTarget, orderedIds: string[]) => void;
  openDetail: (taskId: string) => void;
  reportError: (message: string | null) => void;
}

/** Un board del proyecto, tal como lo lista la vista «Boards» (D-215). */
export interface ResumenBoard {
  id: string;
  titulo: string;
  taskId: string | null;
  actualizado: string;
  /** Primeras líneas de texto, para la tarjeta. */
  vistaPrevia: string;
  bloques: number;
}
