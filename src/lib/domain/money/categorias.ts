// D-225: las categorías de gasto se ven en dos grupos. Las «del presupuesto»
// son las que tienen línea en Presupuesto; las demás son subcategorías de gasto
// NO PLANEADO (regalos, médico, una reparación…). No hay columna nueva: que un
// gasto sea no planeado se deduce de que su categoría no tiene línea, igual que
// lo mide la pestaña Análisis.

/** Valor de la opción «+ Agregar concepto no planeado…» del formulario. */
export const NUEVA_NO_PLANEADA = "__nueva_no_planeada__";

const clave = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

// El catálogo trae nombres que no son de gasto: «Ingreso» y «Ahorro» (la que
// ponen las transferencias). No se ofrecen como no planeado; si alguien les puso
// línea en el presupuesto, ahí sí salen.
const NO_SON_DE_GASTO = new Set(["ingreso", "ingresos", "ahorro"]);

const ordenar = (xs: string[]) => [...xs].sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));

/** Reparte el catálogo en «del presupuesto» y «no planeado», sin repetidos. */
export function gruposDeCategorias(presupuesto: string[], catalogo: string[]): { presupuesto: string[]; noPlaneadas: string[] } {
  const vistas = new Set<string>();
  const delPresupuesto: string[] = [];
  for (const c of presupuesto) {
    const k = clave(c);
    if (!k || vistas.has(k)) continue;
    vistas.add(k);
    delPresupuesto.push(c.trim());
  }
  const noPlaneadas: string[] = [];
  for (const c of catalogo) {
    const k = clave(c);
    if (!k || vistas.has(k) || NO_SON_DE_GASTO.has(k)) continue;
    vistas.add(k);
    noPlaneadas.push(c.trim());
  }
  return { presupuesto: ordenar(delPresupuesto), noPlaneadas: ordenar(noPlaneadas) };
}

/**
 * La categoría que de verdad se guarda. Si se eligió «agregar», se usa lo
 * escrito; y si lo escrito ya existe con otra forma («regalos» vs «Regalos»,
 * «medico» vs «Médico»), se usa el nombre que ya existe para no partir el
 * análisis en dos.
 */
export function categoriaElegida(elegida: string, nueva: string, existentes: string[]): string {
  const nombre = (elegida === NUEVA_NO_PLANEADA ? nueva : elegida).replace(/\s+/g, " ").trim();
  if (!nombre) return "";
  const k = clave(nombre);
  return existentes.find((e) => clave(e) === k)?.trim() ?? nombre;
}
