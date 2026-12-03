"use client";

import { useRef, useState, useTransition } from "react";
import { registrarPago, registrarCargo } from "../actions";

type Modo = "pago" | "cargo";

/** Registrar una aportación (gasto en Money) o un cargo (sube la deuda). D-213. */
export default function RegistrarEnDeuda({
  debtId,
  hoy,
  cuentas,
  pagoSugerido
}: {
  debtId: string;
  hoy: string;
  cuentas: { id: string; name: string }[];
  pagoSugerido: number;
}) {
  const [modo, setModo] = useState<Modo>("pago");
  const [pending, startTransition] = useTransition();
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="seg self-start" role="tablist" aria-label="Qué registrar">
        {(["pago", "cargo"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={modo === m}
            className={`seg-item${modo === m ? " active" : ""}`}
            onClick={() => {
              setModo(m);
              setAviso(null);
            }}
          >
            {m === "pago" ? "Aportación" : "Cargo o interés"}
          </button>
        ))}
      </div>
      <form
        ref={form}
        key={modo}
        className="flex flex-col gap-2"
        action={(fd) =>
          startTransition(async () => {
            const r = modo === "pago" ? await registrarPago(debtId, fd) : await registrarCargo(debtId, fd);
            if (r.ok) {
              form.current?.reset();
              setAviso({ ok: true, texto: modo === "pago" ? "Aportación registrada. También quedó como gasto en Money." : "Cargo registrado." });
            } else setAviso({ ok: false, texto: r.reason });
          })
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <input
            name="amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            placeholder="Monto"
            defaultValue={modo === "pago" && pagoSugerido > 0 ? pagoSugerido : undefined}
            required
          />
          <input name="date" type="date" defaultValue={hoy} max={hoy} required />
        </div>
        {modo === "pago" ? (
          cuentas.length ? (
            <select name="accountId" defaultValue={cuentas[0]!.id} aria-label="Cuenta de la que sale">
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  Sale de {c.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs" style={{ color: "var(--warn)" }}>
              Necesitas una cuenta en Money para registrar de dónde sale el pago.
            </p>
          )
        ) : (
          <input name="note" placeholder="Qué fue (intereses de marzo, comisión…)" maxLength={200} />
        )}
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          {modo === "pago"
            ? "Se guarda como gasto en Money con la categoría «Deudas»: sale de tu cuenta y baja el saldo."
            : "Un cargo sube lo que debes. Úsalo para intereses, comisiones o compras nuevas."}
        </p>
        {aviso && (
          <div className="text-xs" role="status" style={{ color: aviso.ok ? "var(--ok)" : "var(--danger)" }}>
            {aviso.texto}
          </div>
        )}
        <div className="flex justify-end">
          <button type="submit" className="btn-primary btn-sm" disabled={pending || (modo === "pago" && !cuentas.length)}>
            {pending ? "…" : modo === "pago" ? "Registrar aportación" : "Registrar cargo"}
          </button>
        </div>
      </form>
    </div>
  );
}
