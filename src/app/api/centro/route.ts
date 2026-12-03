import { NextResponse } from "next/server";
import { datosDelCentro } from "@/lib/centro/inicio";

/**
 * El contenido del centro premium (D-166).
 *
 * POR QUÉ UNA RUTA Y NO EL LAYOUT. Con premium por defecto, cada carga de
 * página de cada persona pasa por el layout de `(app)`. Si el contenido del
 * centro —rutinas, dinero, tareas, brief— se leyera ahí, toda la aplicación
 * pagaría media aplicación en cada clic. La puerta del layout sigue costando
 * una RPC; esto se pide SOLO al abrir el centro.
 *
 * Y por `fetch` y no como Server Action, por lo mismo que el respaldo del brief:
 * Next ejecuta en fila las Server Actions de un mismo cliente, y el centro se
 * abre justo cuando la persona quiere hacer algo.
 *
 * D-211: el cuerpo vive en `src/lib/centro/inicio.ts`, compartido con
 * `/api/centro/inicio` y con el Centro que llega pintado desde el layout.
 */
export const dynamic = "force-dynamic";
// Pensar las sugerencias puede costar unos segundos cuando toca franja nueva.
export const maxDuration = 60;

export async function GET() {
  const r = await datosDelCentro();
  if (r.estado === 401) return NextResponse.json({ ok: false, reason: "Sin sesión." }, { status: 401 });
  if (r.estado === 503) return NextResponse.json({ ok: false, reason: "No se pudo preparar el centro." }, { status: 503 });
  return NextResponse.json(r.cuerpo);
}
