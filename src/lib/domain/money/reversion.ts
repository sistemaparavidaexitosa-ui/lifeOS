// D-226: una reversión y su original son UN PAR que se anula: los dos quedan
// en estado «Reversed» y ningún cálculo cuenta ninguno de los dos.
//
// Antes solo el original quedaba «Reversed»; la reversión quedaba «Posted» con
// las líneas invertidas. Como los saldos ignoran lo «Reversed» pero sí sumaban
// la reversión, el dinero se devolvía DOS veces: cuenta con 1000, gasto de 500,
// reverso → 1500 en vez de 1000.

const PREFIJO = "reversal-";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** dedupe_key de la reversión de `originalId`. */
export function claveDeReversion(originalId: string, ahora: number): string {
  return `${PREFIJO}${originalId}-${ahora}`;
}

/** Si el asiento es una reversión, el id de su original; si no, null. */
export function originalDeReversion(dedupeKey: string | null | undefined): string | null {
  if (!dedupeKey?.startsWith(PREFIJO)) return null;
  return UUID.exec(dedupeKey.slice(PREFIJO.length))?.[0] ?? null;
}

/** Prefijo para buscar (con `like`) las reversiones de un original. */
export function patronDeReversiones(originalId: string): string {
  return `${PREFIJO}${originalId}-%`;
}

/**
 * Cuánto hay que DEVOLVER al saldo de la deuda al eliminar un asiento. Solo si
 * el pago seguía vivo: si ya se había reversado, la reversión ya lo devolvió.
 */
export function devolucionADeuda(asiento: { status: string; debtId: string | null; lineas: number[] }): number {
  if (!asiento.debtId || asiento.status === "Reversed") return 0;
  return Math.abs(asiento.lineas.reduce((s, l) => s + l, 0));
}
