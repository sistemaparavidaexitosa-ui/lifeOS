"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { borrarAjuste } from "../actions";
import { money, fdate } from "@/lib/format";

export interface MovimientoDeDeuda {
  id: string;
  fecha: string;
  /** Con signo: < 0 baja la deuda. */
  monto: number;
  tipo: "pago" | "antes" | "cargo" | "ajuste";
  nota: string;
}

const ETIQUETA = { pago: "Aportación", antes: "Pagado antes de registrarla", cargo: "Cargo", ajuste: "Ajuste" } as const;

/** Aportaciones y cargos, lo más reciente arriba. Las aportaciones se reversan en Money. */
export default function MovimientosDeDeuda({ movimientos, currency, locale }: { movimientos: MovimientoDeDeuda[]; currency: string; locale: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="deuda-movs">
      {movimientos.map((m) => (
        <div key={`${m.tipo}-${m.id}`} className="deuda-mov">
          <span className={`deuda-mov-punto ${m.monto < 0 ? "baja" : "sube"}`} aria-hidden />
          <div className="grow min-w-0">
            <b className="block text-sm">{ETIQUETA[m.tipo]}</b>
            <span className="text-xs truncate block" style={{ color: "var(--muted)" }}>
              {fdate(m.fecha, locale)}
              {m.nota ? ` · ${m.nota}` : ""}
            </span>
          </div>
          <b className="text-sm" style={{ color: m.monto < 0 ? "var(--ok)" : "var(--danger)", whiteSpace: "nowrap" }}>
            {m.monto < 0 ? "−" : "+"}
            {money(Math.abs(m.monto), currency, locale)}
          </b>
          {m.tipo === "pago" && (
            <Link href="/money" className="btn-ghost btn-sm" title="Las aportaciones se reversan desde Money">
              Money
            </Link>
          )}
          {(m.tipo === "cargo" || m.tipo === "ajuste") && (
            <button
              type="button"
              className="btn-ghost btn-sm"
              disabled={pending}
              aria-label={`Borrar ${ETIQUETA[m.tipo].toLowerCase()} del ${fdate(m.fecha, locale)}`}
              onClick={() =>
                startTransition(async () => {
                  const r = await borrarAjuste(m.id);
                  setError(r.ok ? null : r.reason);
                })
              }
            >
              Borrar
            </button>
          )}
        </div>
      ))}
      {error && <div className="text-xs mt-1" style={{ color: "var(--danger)" }}>{error}</div>}
    </div>
  );
}
