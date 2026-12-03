"use client";

import { useMemo, useState } from "react";
import DebtCurve from "@/components/charts/DebtCurve";
import { filasDeCurva, proyectarDeuda, type PuntoDeDeuda } from "@/lib/domain/money/curva-deuda.ts";
import { money, money0, fdate } from "@/lib/format";

/**
 * La curva de UNA deuda con su proyección, que responde al pago mensual que
 * la persona escriba (D-213). Por defecto, el pago mínimo.
 */
export default function CurvaDeDeuda({
  historia,
  saldo,
  tasa,
  pagoMinimo,
  hoy,
  currency,
  locale
}: {
  historia: PuntoDeDeuda[];
  saldo: number;
  tasa: number;
  pagoMinimo: number;
  hoy: string;
  currency: string;
  locale: string;
}) {
  const [pago, setPago] = useState(pagoMinimo > 0 ? pagoMinimo : Math.ceil(saldo / 12));
  const proyeccion = useMemo(() => proyectarDeuda(saldo, tasa, pago, hoy), [saldo, tasa, pago, hoy]);
  const filas = useMemo(() => filasDeCurva(historia, proyeccion.puntos), [historia, proyeccion]);

  return (
    <div className="flex flex-col gap-3">
      {filas.length >= 2 ? (
        <DebtCurve data={filas} hoy={hoy} currency={currency} locale={locale} />
      ) : (
        <p className="text-sm" style={{ color: "var(--muted)" }}>Aún no hay movimientos para dibujar.</p>
      )}
      {saldo > 0 && (
        <div className="deuda-plan">
          <label className="text-xs" htmlFor="pago-mensual" style={{ color: "var(--muted)" }}>
            Si pagas al mes
          </label>
          <input
            id="pago-mensual"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={pago || ""}
            onChange={(e) => setPago(Number(e.target.value))}
          />
          <p className="text-sm">
            {proyeccion.meses === null ? (
              <span style={{ color: "var(--danger)" }}>
                Con {money0(pago, currency, locale)} al mes no alcanza ni para el interés ({money0((saldo * tasa) / 1200, currency, locale)}): la
                deuda no baja.
              </span>
            ) : (
              <>
                La liquidas en <b>{proyeccion.meses} {proyeccion.meses === 1 ? "mes" : "meses"}</b>, hacia el{" "}
                <b>{fdate(proyeccion.fechaFin, locale)}</b>
                {proyeccion.interes > 0 && <>, y pagas {money(proyeccion.interes, currency, locale)} de interés</>}.
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}
