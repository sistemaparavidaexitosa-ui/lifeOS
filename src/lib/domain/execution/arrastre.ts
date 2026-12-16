// Arrastrar una tarea en el árbol de la Lista: dónde cae y bajo quién.
//
// Se mantiene pulsada una fila (en el teléfono o con el ratón) y se arrastra.
// Arriba/abajo elige el hueco entre dos filas; a la derecha/izquierda elige el
// nivel, como en Things o en Notas del iPhone al sangrar. El hueco limita los
// niveles posibles:
//   - nunca más hondo que hija de la fila de arriba (`prev.nivel + 1`);
//   - nunca menos que la fila de abajo, porque esa fila quedaría «colgando» de
//     la que se suelta sin que nadie lo haya pedido;
//   - nunca más allá de los subniveles que la Lista dibuja.
//
// Puro: recibe las filas VISIBLES (las que la persona ve en pantalla, sin la
// que arrastra ni su rama) y las tareas, y devuelve el padre nuevo y el orden
// de sus hermanas, listo para `BoardApi.moveTask`.

import { sortTasks, type BoardTaskLike } from "../board.ts";
import { MAX_SUBNIVELES } from "./arbol.ts";

export interface FilaVisible {
  id: string;
  nivel: number;
}

/** Niveles posibles en el hueco entre `prev` (arriba) y `next` (abajo). */
export function rangoDeNivel(prev: FilaVisible | null, next: FilaVisible | null, maximo = MAX_SUBNIVELES): { min: number; max: number } {
  const max = prev ? Math.min(prev.nivel + 1, maximo) : 0;
  const min = next ? Math.min(next.nivel, max) : 0;
  return { min, max };
}

export function limitarNivel(deseado: number, rango: { min: number; max: number }): number {
  return Math.max(rango.min, Math.min(rango.max, deseado));
}

export interface Destino {
  parentTaskId: string | null;
  groupId: string | null;
  /** Todas las hermanas en su orden nuevo, con la movida dentro. */
  orden: string[];
}

/**
 * Padre y orden nuevos al soltar `movidaId` debajo de `prev` en el nivel
 * `nivel`. Sin `prev`, va la primera de las principales.
 *
 * - `nivel = prev.nivel + 1`: primera hija de `prev`.
 * - `nivel <= prev.nivel`: hermana de su antepasado en ese nivel, justo
 *   después de él (después de toda su rama, que es lo que se ve).
 *
 * Devuelve null si el destino no tiene sentido (la tarea dentro de sí misma o
 * de su propia rama) o si no cambia nada.
 */
export function destinoAlSoltar<T extends BoardTaskLike>(tasks: T[], movidaId: string, prev: FilaVisible | null, nivel: number): Destino | null {
  const porId = new Map(tasks.map((t) => [t.id, t]));
  const movida = porId.get(movidaId);
  if (!movida) return null;

  let parentTaskId: string | null;
  let despuesDe: string | null;
  if (!prev) {
    parentTaskId = null;
    despuesDe = null;
  } else if (nivel > prev.nivel) {
    parentTaskId = prev.id;
    despuesDe = null;
  } else {
    // El antepasado de `prev` que está en `nivel`.
    let ancla = porId.get(prev.id);
    for (let n = prev.nivel; n > nivel && ancla; n--) ancla = ancla.parentTaskId ? porId.get(ancla.parentTaskId) : undefined;
    if (!ancla) return null;
    parentTaskId = ancla.parentTaskId;
    despuesDe = ancla.id;
  }

  // Ni dentro de sí misma ni dentro de su propia rama.
  for (let p = parentTaskId; p; p = porId.get(p)?.parentTaskId ?? null) {
    if (p === movidaId) return null;
  }

  const padre = parentTaskId ? porId.get(parentTaskId) : undefined;
  const ancla = despuesDe ? porId.get(despuesDe) : undefined;
  const groupId = padre?.groupId ?? ancla?.groupId ?? movida.groupId;

  const hermanas = sortTasks(
    tasks.filter((t) => t.id !== movidaId && (parentTaskId ? t.parentTaskId === parentTaskId : !t.parentTaskId && t.groupId === groupId)),
    "manual"
  ).map((t) => t.id);
  const indice = despuesDe ? hermanas.indexOf(despuesDe) + 1 : 0;
  const orden = [...hermanas.slice(0, indice), movidaId, ...hermanas.slice(indice)];

  if (parentTaskId === movida.parentTaskId && groupId === movida.groupId) {
    const antes = sortTasks(
      tasks.filter((t) => (parentTaskId ? t.parentTaskId === parentTaskId : !t.parentTaskId && t.groupId === groupId)),
      "manual"
    ).map((t) => t.id);
    if (antes.join() === orden.join()) return null;
  }
  return { parentTaskId, groupId, orden };
}
