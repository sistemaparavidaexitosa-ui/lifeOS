// src/lib/domain/centro/ia/herramientas.ts
// Las herramientas que ve DeepSeek (spec §7.3). Puro: solo declaraciones.
import { herramienta, type HerramientaOpenAI } from "./openai.ts";
import { TIPOS_MOSTRAR, SECCIONES_DE_TARJETA } from "./mostrar.ts";
import { MEMORY_SCOPES } from "../../insights/memory.ts";

const S = (description: string) => ({ type: "string" as const, description });

export const HERRAMIENTAS_BASE: HerramientaOpenAI[] = [
  herramienta(
    "esquema",
    "Columnas con tipo, obligatorias, checks (valores de enum) y referencias de las tablas pedidas. Úsala antes de escribir en una tabla que no conoces bien.",
    { tablas: { type: "array", items: { type: "string" }, description: "Nombres de tabla del esquema public." } },
    ["tablas"]
  ),
  herramienta(
    "consultar_sql",
    "Ejecuta UN SELECT de PostgreSQL de solo lectura con los permisos de la persona (máx. 200 filas). Agrega en SQL (count, sum, avg, date_trunc, joins). Sin ';' en medio.",
    { sql: S("La consulta SELECT."), para: S("Qué quieres averiguar, en pocas palabras.") },
    ["sql"]
  ),
  herramienta(
    "escribir",
    "Crea, edita o borra una fila en cualquier tabla de la persona. Crear/editar se hacen al momento; borrar y dinero pueden quedar pendientes de su aprobación. Devuelve la acción (con id para deshacer) y la fila.",
    {
      tabla: S("Tabla del esquema public."),
      operacion: { type: "string", enum: ["crear", "editar", "borrar"] },
      id: S("El id de la fila (editar y borrar)."),
      campos: { type: "object", description: "Columna → valor. Para crear: lo obligatorio. Para editar: solo lo que cambia. No pongas id, user_id ni created_at." }
    },
    ["tabla", "operacion"]
  ),
  herramienta("deshacer", "Deshace una acción hecha por su id.", { accion_id: S("Id de la acción.") }, ["accion_id"]),
  herramienta("aprobar", "Ejecuta una acción pendiente cuando la persona dijo que sí.", { accion_id: S("Id de la acción pendiente.") }, ["accion_id"]),
  herramienta("rechazar", "Descarta una acción pendiente cuando la persona dijo que no.", { accion_id: S("Id de la acción pendiente.") }, ["accion_id"]),
  herramienta(
    "mostrar",
    "Enseña datos en la respuesta como una sección visual. metricas/lista/progreso/ir_a usan items; tabla usa columnas+filas; grafica usa grafica.puntos; insight usa texto (sin cifras).",
    {
      tipo: { type: "string", enum: [...TIPOS_MOSTRAR] },
      titulo: S("Título corto."),
      texto: S("Solo para insight."),
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: S("Id de la fila si viene de una."),
            titulo: S("Nombre."),
            etiqueta: S("Etiqueta (metricas, ir_a)."),
            valor: S("Valor ya formateado (metricas, progreso)."),
            detalle: S("Detalle corto."),
            estado: S("Estado corto."),
            pct: { type: "number", description: "0–100 (progreso)." },
            href: S("Ruta interna de la app, p. ej. /money o /execution?project=<id>.")
          }
        }
      },
      columnas: { type: "array", items: { type: "string" } },
      filas: { type: "array", items: { type: "array", items: { type: "string" } } },
      grafica: {
        type: "object",
        properties: {
          tipo: { type: "string", enum: ["linea", "barras"] },
          unidad: S("MXN, %, kg…"),
          puntos: { type: "array", items: { type: "object", properties: { x: S("Etiqueta del eje."), y: { type: "number" } } } }
        }
      }
    },
    ["tipo"]
  ),
  herramienta(
    "fijar_tarjeta",
    "Fija una tarjeta en el Centro que se recalcula con una consulta SELECT cada vez que la persona lo abre. parametros nombra columnas: metricas {etiqueta, valor} (o una sola fila: cada columna es una métrica); lista {titulo, detalle, estado}; chart {x, y, tipo, unidad}; progreso {titulo, actual, meta}; table usa todas.",
    {
      titulo: S("Título (máx. 80)."),
      seccion: { type: "string", enum: [...SECCIONES_DE_TARJETA] },
      consulta: S("SELECT que la alimenta."),
      parametros: { type: "object", description: "Qué columna va dónde." }
    },
    ["titulo", "seccion", "consulta"]
  ),
  herramienta("quitar_tarjeta", "Quita una tarjeta fijada.", { id: S("Id de la tarjeta.") }, ["id"]),
  herramienta("ordenar_tarjetas", "Reordena las tarjetas fijadas.", { ids: { type: "array", items: { type: "string" }, description: "Ids en el orden nuevo." } }, ["ids"]),
  herramienta(
    "recordar",
    "Guarda algo que aprendiste de la persona y no está en sus datos (preferencia, contexto). Caduca solo.",
    { texto: S("Lo que hay que recordar, en una frase."), ambito: { type: "string", enum: [...MEMORY_SCOPES] } },
    ["texto", "ambito"]
  ),
  herramienta("buscar_web", "Busca en internet. Cita lo que uses con su enlace.", { consulta: S("Qué buscar.") }, ["consulta"]),
  herramienta("leer_pagina", "Lee una página web (texto en Markdown).", { url: S("URL http(s).") }, ["url"])
];

export const HERRAMIENTAS_DESARROLLADOR: HerramientaOpenAI[] = [
  herramienta("leer_manual", "El manual de la app generado en el último despliegue: rutas, variables, decisiones, código sin usar.", { parte: { type: "string", enum: ["rutas", "variables", "decisiones", "codigo_sin_usar", "todo"] } }, []),
  herramienta(
    "proponer_mejora",
    "Registra una mejora de la app que la persona aceptó, como encargo claro para Claude.",
    {
      titulo: S("Qué (máx. 160)."),
      detalle: S("Por qué, qué cambiar y dónde en el código."),
      evidencia: { type: "object", description: "Datos que la sostienen (rutas, archivos, conteos)." },
      aceptada: { type: "boolean", description: "true si la persona ya dijo que sí." }
    },
    ["titulo", "detalle"]
  ),
  herramienta(
    "marcar_mejora",
    "Cambia el estado de una mejora registrada.",
    { id: S("Id de la mejora."), estado: { type: "string", enum: ["nueva", "aceptada", "descartada", "hecha"] } },
    ["id", "estado"]
  )
];
