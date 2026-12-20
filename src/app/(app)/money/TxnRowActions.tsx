"use client";

import { useState, useTransition } from "react";
import { deleteEntry, reconcileEntry, reverseEntry } from "./actions";

// D-226: «Reversar» deja rastro (el par original + reversión, ambos anulados);
// «Eliminar» borra el registro como si no se hubiera anotado —para lo capturado
// por error—. Si el registro tiene reversión, o es una, se borra el par.
export default function TxnRowActions({ entryId, status, esReversion }: { entryId: string; status: string; esReversion: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const correr = (accion: () => Promise<void>) =>
    startTransition(async () => {
      try {
        await accion();
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error");
      }
    });

  const pareja = status === "Reversed";

  return (
    <div className="flex gap-1" style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
      {!pareja && status !== "Reconciled" && (
        <button className="btn-ghost btn-sm" disabled={pending} onClick={() => correr(() => reconcileEntry(entryId))}>
          Conciliar
        </button>
      )}
      {!pareja && !esReversion && (
        <button
          className="btn-ghost btn-sm"
          disabled={pending}
          onClick={() => {
            if (confirm("¿Reversar este movimiento? Queda el registro y una reversión que lo anula; los saldos vuelven a como estaban.")) {
              correr(() => reverseEntry(entryId));
            }
          }}
        >
          Reversar
        </button>
      )}
      <button
        className="btn-ghost btn-sm"
        style={{ color: "var(--danger)" }}
        disabled={pending}
        onClick={() => {
          const texto = pareja
            ? "¿Eliminar este movimiento y su reversión? Desaparecen los dos, sin dejar rastro."
            : "¿Eliminar este movimiento? Se borra como si no lo hubieras anotado; si era pago de deuda, el monto vuelve a la deuda.";
          if (confirm(texto)) correr(() => deleteEntry(entryId));
        }}
      >
        {pending ? "…" : "Eliminar"}
      </button>
      {error && <span className="chip danger">{error}</span>}
    </div>
  );
}
