"use server";
// Boards de proyecto (D-215): crear desde una tarea, guardar, borrar y pedirle
// bloques a la IA.
//
// La IA NO escribe: `pedirBloquesIa` devuelve una propuesta y es el editor el
// que la inserta y la guarda por el camino de siempre (`guardarBoard`). Mismo
// reparto que el plan de proyecto con IA: lo que no convence sale gratis.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/data/session";
import { iaDeepSeek } from "@/config/env";
import { buscarEnWeb, generarJsonDeepSeek, leerPaginaWeb } from "@/lib/ai/deepseek-provider";
import type { GeminiSchema, FunctionDeclaration } from "@/lib/domain/ai/tools.ts";
import { sanearBloques, textoPlanoDelBoard, type Bloque } from "@/lib/domain/execution/board-bloques.ts";
import type { Json } from "@/types/database.types";

const uuid = z.string().uuid();

export async function crearBoardDesdeTarea(taskId: string): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
  if (!uuid.safeParse(taskId).success) return { ok: false, reason: "Tarea inválida." };
  const user = await getSessionUser();
  if (!user) return { ok: false, reason: "La sesión expiró." };
  const supabase = await createClient();

  const { data: tarea } = await supabase.from("tasks").select("id, title, project_id").eq("id", taskId).maybeSingle();
  if (!tarea) return { ok: false, reason: "No encontré la tarea." };

  // Una tarea, un board: si ya existe, se abre ese.
  const { data: existente } = await supabase.from("project_boards").select("id").eq("task_id", taskId).maybeSingle();
  if (existente) return { ok: true, id: existente.id };

  const { data, error } = await supabase
    .from("project_boards")
    .insert({
      project_id: tarea.project_id,
      task_id: tarea.id,
      title: (tarea.title || "Board").slice(0, 200),
      blocks: [] as Json,
      created_by: user.id
    })
    .select("id")
    .single();
  if (error || !data) {
    // Dos toques seguidos: el índice único ganó la carrera, el otro ya existe.
    const { data: otro } = await supabase.from("project_boards").select("id").eq("task_id", taskId).maybeSingle();
    if (otro) return { ok: true, id: otro.id };
    return { ok: false, reason: error?.code === "42501" ? "No tienes permiso para editar este proyecto." : "No se pudo crear el board." };
  }
  revalidatePath("/execution");
  return { ok: true, id: data.id };
}

const guardarSchema = z.object({
  id: uuid,
  titulo: z.string().trim().min(1, "El board necesita un nombre.").max(200),
  bloques: z.array(z.unknown()).max(300),
  version: z.number().int().min(1)
});

export type ResultadoGuardar =
  | { ok: true; version: number }
  | { ok: false; reason: string; conflicto?: boolean };

/**
 * Guarda el board entero. Solo si nadie lo guardó después de que este editor
 * lo leyera (`version`): si no, `conflicto` y el editor ofrece recargar.
 */
export async function guardarBoard(input: { id: string; titulo: string; bloques: unknown[]; version: number }): Promise<ResultadoGuardar> {
  const p = guardarSchema.safeParse(input);
  if (!p.success) return { ok: false, reason: p.error.issues[0]?.message ?? "Datos inválidos." };
  const supabase = await createClient();
  const bloques = sanearBloques(p.data.bloques);
  const { data, error } = await supabase
    .from("project_boards")
    .update({ title: p.data.titulo, blocks: bloques as unknown as Json, version: p.data.version + 1 })
    .eq("id", p.data.id)
    .eq("version", p.data.version)
    .select("version")
    .maybeSingle();
  if (error) return { ok: false, reason: error.code === "23514" ? "El board es demasiado grande." : "No se pudo guardar." };
  if (!data) {
    const { data: actual } = await supabase.from("project_boards").select("version").eq("id", p.data.id).maybeSingle();
    if (!actual) return { ok: false, reason: "No tienes permiso para editar este board o ya no existe." };
    return { ok: false, reason: "Este board cambió en otra pestaña o lo editó otra persona.", conflicto: true };
  }
  return { ok: true, version: data.version };
}

export async function borrarBoard(id: string): Promise<{ ok: boolean; reason?: string; projectId?: string }> {
  if (!uuid.safeParse(id).success) return { ok: false, reason: "Board inválido." };
  const supabase = await createClient();
  // Las fotos del board, antes que el board: las políticas del bucket miran
  // el board para dejar borrar, y sin él ya no se podría.
  const { data: archivos } = await supabase.storage.from("board-images").list(id, { limit: 1000 });
  if (archivos?.length) await supabase.storage.from("board-images").remove(archivos.map((a) => `${id}/${a.name}`));
  const { data, error } = await supabase.from("project_boards").delete().eq("id", id).select("project_id").maybeSingle();
  if (error || !data) return { ok: false, reason: "No se pudo borrar el board." };
  revalidatePath("/execution");
  return { ok: true, projectId: data.project_id };
}

// ── IA ───────────────────────────────────────────────────────────────────────

const pedirSchema = z.object({
  boardId: uuid,
  pedido: z.string().trim().min(3, "Cuenta qué quieres crear.").max(1500),
  investigar: z.boolean()
});

/** La forma que se le enseña al modelo: un bloque «plano» con todos los campos posibles. */
const ESQUEMA: GeminiSchema = {
  type: "OBJECT",
  properties: {
    bloques: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          tipo: { type: "STRING", enum: ["titulo", "subtitulo", "texto", "lista", "numerada", "tareas", "cita", "aviso", "separador", "tabla", "hoja", "grafica", "pizarra"] },
          texto: { type: "STRING", description: "Solo titulo/subtitulo/texto/cita/aviso" },
          items: { type: "ARRAY", items: { type: "STRING", description: "Solo lista/numerada/tareas" } },
          titulo: { type: "STRING", description: "Solo tabla/hoja/grafica/pizarra" },
          forma: { type: "STRING", enum: ["barras", "lineas", "area", "pastel"] },
          columnas: { type: "ARRAY", items: { type: "STRING", description: "Encabezados; en grafica la 1ª es la etiqueta" } },
          filas: { type: "ARRAY", items: { type: "ARRAY", items: { type: "STRING", description: "Una celda (en hoja puede ser fórmula «=SUMA(B2:B5)»)" } } },
          alto: { type: "NUMBER", description: "Solo pizarra: alto del lienzo" },
          elementos: {
            type: "ARRAY",
            description: "Solo pizarra",
            items: {
              type: "OBJECT",
              properties: {
                id: { type: "STRING" },
                forma: { type: "STRING", enum: ["caja", "redonda", "elipse", "rombo", "nota", "texto"] },
                texto: { type: "STRING" },
                x: { type: "NUMBER" },
                y: { type: "NUMBER" },
                w: { type: "NUMBER" },
                h: { type: "NUMBER" },
                color: { type: "STRING", enum: ["neutro", "amarillo", "verde", "azul", "rosa", "morado", "naranja"] }
              }
            }
          },
          flechas: {
            type: "ARRAY",
            description: "Solo pizarra",
            items: {
              type: "OBJECT",
              properties: {
                de: { type: "STRING", description: "id del elemento de origen" },
                a: { type: "STRING", description: "id del elemento de destino" },
                punta: { type: "STRING", enum: ["fin", "ambas", "ninguna"] },
                texto: { type: "STRING", description: "Etiqueta corta o vacío" }
              }
            }
          }
        }
      }
    }
  }
};

const SISTEMA = `Eres el asistente de los Boards de lifeOS: páginas de trabajo al estilo de Notion que cuelgan de una tarea de un proyecto.
La persona te pide algo para su board y tú respondes con BLOQUES que se insertarán en la página. Escribe en español, claro y concreto, sin relleno.

Tipos de bloque:
- titulo, subtitulo, texto, cita, aviso → usan "texto". "aviso" es un recuadro destacado para una idea clave o una advertencia.
- lista (viñetas), numerada (pasos en orden), tareas (casillas por hacer) → usan "items" (un texto por elemento).
- separador → sin campos.
- tabla → "titulo", "columnas" (encabezados) y "filas" (cada fila con tantas celdas como columnas, todas texto).
- pizarra → un diagrama libre (flujo, mapa mental, organigrama, proceso): "titulo", "alto", "elementos" y "flechas". Cada elemento: "id" corto, "forma" (caja | redonda | elipse | rombo para decisiones | nota | texto), "texto" breve, posición "x","y" y tamaño "w","h" en un lienzo de 1000 de ancho (cajas de ~200×90, deja ~80 de separación), "color" opcional. Cada flecha: "de" y "a" con ids de elementos, "punta" (fin | ambas | ninguna) y "texto" opcional (p. ej. "sí"/"no"). Acomoda el diagrama de arriba abajo o de izquierda a derecha sin encimar elementos; "alto" = lo que ocupe + 40.
- hoja → una hoja de cálculo como Excel, con FÓRMULAS que se recalculan: "titulo" y "filas" (una rejilla: la fila 1 de "filas" es la fila 1 de la hoja, columnas A, B, C…; sin "columnas"). Úsala para presupuestos, cotizaciones, costos, comparativas con totales: todo lo que lleve cuentas. Las celdas con cuentas van como fórmula de Excel en español con «;» y referencias A1: "=B2*C2", "=SUMA(D2:D9)", "=PROMEDIO(…)", "=SI(D10>5000;\"Excede\";\"OK\")", "=REDONDEAR(…;2)", "=SUMAR.SI(…;…;…)", "=CONTAR.SI(…)", "=MAX/MIN(…)". Cuenta bien las filas para que las referencias apunten a la celda correcta (la fila 1 suele ser encabezados). Los números sin unidades ni separadores de miles ("1500", no "$1,500"); porcentajes como "16%".
- grafica → "titulo", "forma" (barras | lineas | area | pastel), "columnas" y "filas". La PRIMERA columna es la etiqueta (categoría o periodo) y cada columna siguiente es una serie NUMÉRICA: escribe solo números en esas celdas, sin unidades (pon la unidad en el encabezado, p. ej. "Monto (MXN)"). Máximo 6 series; pastel solo con una serie.

Reglas:
- Devuelve solo lo que se pidió. Si piden una tabla, una tabla (con un subtitulo encima si ayuda); no un informe entero.
- Usa el contexto de la tarea y del board para que el contenido sea de ESTA tarea, no genérico.
- Nunca inventes datos que parezcan reales (precios, estadísticas, fechas) sin decirlo: si son estimaciones o de ejemplo, indícalo en el titulo o en un texto breve.
- Tablas de 3 a 8 columnas y como máximo 40 filas. Gráficas de 2 a 24 puntos. Hojas de hasta 10 columnas y 60 filas.
- Si piden cuentas, totales o algo «como Excel», usa hoja (con fórmulas), no tabla.`;

const HERRAMIENTAS: FunctionDeclaration[] = [
  {
    name: "buscar_en_web",
    description: "Busca en la web. Devuelve títulos, enlaces y resúmenes.",
    parameters: { type: "OBJECT", properties: { consulta: { type: "STRING", description: "Qué buscar" } }, required: ["consulta"] }
  },
  {
    name: "leer_pagina",
    description: "Lee el texto de una página web (un enlace que devolvió la búsqueda).",
    parameters: { type: "OBJECT", properties: { url: { type: "STRING", description: "El enlace" } }, required: ["url"] }
  }
];

export async function pedirBloquesIa(input: { boardId: string; pedido: string; investigar: boolean }): Promise<{ ok: true; bloques: Bloque[] } | { ok: false; reason: string }> {
  const p = pedirSchema.safeParse(input);
  if (!p.success) return { ok: false, reason: p.error.issues[0]?.message ?? "Datos inválidos." };
  const config = iaDeepSeek();
  if (!config.apiKey) return { ok: false, reason: "La IA no está configurada (falta DEEPSEEK_API_KEY)." };

  const supabase = await createClient();
  const { data: board } = await supabase.from("project_boards").select("id, title, blocks, project_id, task_id").eq("id", p.data.boardId).maybeSingle();
  if (!board) return { ok: false, reason: "No encontré el board." };

  const [{ data: proyecto }, { data: tarea }, { data: subtareas }] = await Promise.all([
    supabase.from("projects").select("title, objective").eq("id", board.project_id).maybeSingle(),
    board.task_id ? supabase.from("tasks").select("title, description, due, status").eq("id", board.task_id).maybeSingle() : Promise.resolve({ data: null }),
    board.task_id ? supabase.from("tasks").select("title").eq("parent_task_id", board.task_id).limit(30) : Promise.resolve({ data: [] as { title: string }[] })
  ]);

  const contexto = [
    `Proyecto: ${proyecto?.title ?? "—"}${proyecto?.objective ? ` — objetivo: ${proyecto.objective}` : ""}`,
    tarea ? `Tarea: ${tarea.title}${tarea.due ? ` (vence ${tarea.due})` : ""}` : null,
    tarea?.description?.trim() ? `Notas de la tarea:\n${tarea.description.trim().slice(0, 2000)}` : null,
    subtareas?.length ? `Subtareas: ${subtareas.map((s) => s.title).join("; ")}` : null,
    `Board «${board.title}». Contenido actual:\n${textoPlanoDelBoard(sanearBloques(board.blocks), 4000) || "(vacío)"}`
  ]
    .filter(Boolean)
    .join("\n\n");

  const r = await generarJsonDeepSeek<Bloque[]>({
    system: SISTEMA,
    prompt: `${contexto}\n\nLo que pide la persona:\n${p.data.pedido}`,
    schema: ESQUEMA,
    maxTokens: 6000,
    validate: (raw) => {
      const lista = raw && typeof raw === "object" ? (raw as { bloques?: unknown }).bloques : null;
      // Las imágenes solo las sube la persona: la IA no puede apuntar a una ruta.
      const bloques = sanearBloques(lista).filter((b) => b.tipo !== "imagen");
      return bloques.length ? { ok: true, value: bloques } : { ok: false, reason: "La IA no devolvió nada que se pueda insertar." };
    },
    ...(p.data.investigar
      ? {
          tools: HERRAMIENTAS,
          maxToolRounds: 4,
          executeTool: async (nombre: string, args: Record<string, unknown>) => {
            if (nombre === "buscar_en_web") return buscarEnWeb(String(args.consulta ?? ""), 6);
            if (nombre === "leer_pagina") {
              const l = await leerPaginaWeb(String(args.url ?? ""));
              return l.ok ? { ...l, contenido: l.contenido.slice(0, 8000) } : l;
            }
            return { error: "Herramienta desconocida." };
          }
        }
      : {})
  });
  if (!r.ok || !r.data) return { ok: false, reason: r.reason ? `La IA no pudo: ${r.reason}` : "La IA no pudo responder." };
  return { ok: true, bloques: r.data };
}
