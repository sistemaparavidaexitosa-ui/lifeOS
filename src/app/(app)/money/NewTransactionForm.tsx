"use client";
import { useState, useTransition } from "react";
import { postTransaction } from "./actions";
import { quincenaFor } from "@/lib/domain/quincena.ts";
import { NUEVA_NO_PLANEADA } from "@/lib/domain/money/categorias.ts";

interface AccountLite {
  id: string;
  name: string;
}
interface DebtLite {
  id: string;
  name: string;
}
interface FamilyMemberLite {
  id: string;
  name: string;
  relationship: string;
}

// PUNTO 1: "Registrar movimiento" es ahora un BOTÓN; el formulario ya no está
//   siempre desplegado (mismo patrón que el resto de formularios del proyecto).
// PUNTO 2: la lista de conceptos de gasto (categorías) SOLO se muestra cuando el
//   tipo es "Gasto". Al seleccionar "Ingreso" (o "Transferencia") desaparece.
// D-223: los gastos se anotan cuando hay tiempo, a veces varios de una sentada.
//   La fecha es la del gasto (cae en SU quincena, y se dice cuál), la categoría
//   es obligatoria, y «Guardar y otro» deja el formulario abierto con la misma
//   fecha y la misma cuenta.
// D-225: la categoría vuelve a ser una lista desplegable (la de texto con
//   sugerencias no se veía en el teléfono), en dos grupos: las del presupuesto
//   y las subcategorías de gasto no planeado, más «Agregar concepto no
//   planeado…», que abre un campo para escribirlo.
export default function NewTransactionForm({
  hoy,
  accounts,
  categorias,
  debts,
  familyMembers
}: {
  hoy: string;
  accounts: AccountLite[];
  categorias: { presupuesto: string[]; noPlaneadas: string[] };
  debts: DebtLite[];
  familyMembers: FamilyMemberLite[];
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"expense" | "income" | "transfer">("expense");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fecha, setFecha] = useState(hoy);
  const [cuenta, setCuenta] = useState(accounts[0]?.id ?? "");
  const [guardados, setGuardados] = useState(0);
  const [categoria, setCategoria] = useState("");
  const quincena = /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? quincenaFor(fecha) : null;

  if (!open) {
    return (
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        + Registrar movimiento
      </button>
    );
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <h3 className="font-bold">Registrar movimiento</h3>
        <button
          type="button"
          className="btn-ghost btn-sm"
          onClick={() => {
            setOpen(false);
            setGuardados(0);
          }}
        >
          {guardados ? "Listo" : "Cancelar"}
        </button>
      </div>
      <form
        // onSubmit y no `action`: con `action`, React limpia el formulario al
        // terminar la transición —que incluye el refresco de la página—, y con
        // «Guardar y otro» borraba lo que ya se estaba escribiendo del siguiente.
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const fd = new FormData(form);
          const otro = (e.nativeEvent as SubmitEvent).submitter?.hasAttribute("data-otro") ?? false;
          startTransition(async () => {
            try {
              await postTransaction(fd);
              form.reset();
              setCategoria("");
              setError(null);
              if (otro) {
                // Fecha, cuenta y tipo se quedan: el siguiente es solo monto,
                // categoría y concepto.
                setGuardados((n) => n + 1);
                form.querySelector<HTMLInputElement>("input[name=amount]")?.focus();
              } else {
                setType("expense");
                setFecha(hoy);
                setGuardados(0);
                setOpen(false);
              }
            } catch (e) {
              setError(e instanceof Error ? e.message : "Error");
            }
          });
        }}
        className="flex flex-col gap-2"
        style={{ display: "flex", flexDirection: "column", gap: 8 }}
      >
        <select name="type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
          <option value="expense">Gasto</option>
          <option value="income">Ingreso</option>
          <option value="transfer">Transferencia</option>
        </select>

        <input name="amount" type="number" min={0} step="0.01" placeholder="Monto" required />
        <input name="memo" placeholder="Concepto / descripción" required />

        <label className="text-xs" style={{ color: "var(--muted)" }}>
          Fecha del movimiento
          <input
            name="effectiveAt"
            type="date"
            value={fecha}
            max={hoy}
            required
            onChange={(e) => setFecha(e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4 }}
          />
        </label>
        {quincena && (
          <div className="text-xs" style={{ color: fecha > hoy ? "var(--danger)" : "var(--muted)", marginTop: -4 }}>
            {fecha > hoy ? "La fecha no puede ser futura." : `Cae en: ${quincena.label} ${quincena.year}`}
          </div>
        )}

        <select name="accountId" required value={cuenta} onChange={(e) => setCuenta(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>

        {type === "transfer" && (
          <select name="accountToId" required>
            <option value="">Cuenta destino…</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}

        {/* PUNTO 2: conceptos de gasto SOLO en tipo "Gasto". D-223: obligatoria.
            D-225: del presupuesto o no planeado; se puede agregar uno nuevo. */}
        {type === "expense" && (
          <>
            <select name="category" required value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Categoría…</option>
              {categorias.presupuesto.length > 0 && (
                <optgroup label="Del presupuesto">
                  {categorias.presupuesto.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="No planeado">
                {categorias.noPlaneadas.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value={NUEVA_NO_PLANEADA}>+ Agregar concepto no planeado…</option>
              </optgroup>
            </select>
            {categoria === NUEVA_NO_PLANEADA && (
              <input
                name="categoryNew"
                placeholder="Concepto no planeado (p. ej. Regalos, Médico)"
                required
                maxLength={80}
                autoComplete="off"
                autoFocus
              />
            )}
            {categoria && categoria !== NUEVA_NO_PLANEADA && (
              <div className="text-xs" style={{ color: "var(--muted)", marginTop: -4 }}>
                {categorias.presupuesto.includes(categoria) ? "Planeado: cuenta contra su línea del presupuesto." : "No planeado: no tiene línea en el presupuesto."}
              </div>
            )}
          </>
        )}

        <select name="familyMemberId" defaultValue="">
          <option value="">— (titular / general del hogar)</option>
          {familyMembers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {m.relationship}
            </option>
          ))}
        </select>

        {type === "expense" && (
          <select name="debtId" defaultValue="">
            <option value="">— (no es pago de deuda)</option>
            {debts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}

        {error && <div className="chip danger">{error}</div>}

        {guardados > 0 && (
          <div className="chip ok">
            {guardados === 1 ? "1 movimiento guardado" : `${guardados} movimientos guardados`} · sigue con el siguiente
          </div>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="submit" className="btn-ghost btn-sm" disabled={pending} data-otro>
            Guardar y otro
          </button>
          <button type="submit" className="btn-primary btn-sm" disabled={pending}>
            {pending ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
      <p className="text-xs" style={{ color: "var(--muted)", marginTop: 8 }}>
        Los pagos de deuda vinculados se reflejan automáticamente en el panel de Deudas (FR-DEB-006).
      </p>
    </div>
  );
}
