import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Card, EmptyState, Progress } from "@/components/ui";
import { money, money0, fdate } from "@/lib/format";
import { netWorth, accountBalance } from "@/lib/domain/money.ts";
import { todayInTimeZone } from "@/lib/domain/datetime.ts";
import { curvaTotal, filasDeCurva, historiaDeDeuda, proyeccionTotal, proyectarDeuda, resumenDeDeuda } from "@/lib/domain/money/curva-deuda.ts";
import { leerDeudas } from "@/lib/money/deudas";
import { getUserTimeZone } from "@/lib/data/profile";
import DebtCurve from "@/components/charts/DebtCurve";
import DebtForm from "./DebtForm";
import DebtSimulator from "./DebtSimulator";
import { getSessionUser } from "@/lib/data/session";

export default async function DebtPage() {
  const supabase = await createClient();
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [{ data: profile }, deudas, { data: assets }, { data: investments }, { data: accounts }, { data: entries }, { data: liabilities }, zona] =
    await Promise.all([
      supabase.from("profiles").select("currency, locale").eq("user_id", user.id).single(),
      leerDeudas(supabase),
      supabase.from("assets").select("value"),
      supabase.from("investments").select("valuation"),
      supabase.from("accounts").select("id, opening_balance"),
      supabase.from("journal_entries").select("*, journal_lines(*)"),
      supabase.from("liabilities").select("value"),
      getUserTimeZone()
    ]);
  if (!profile) throw new Error("Perfil no encontrado.");
  const { currency, locale } = profile;
  const hoy = todayInTimeZone(zona);

  const entriesForDomain = (entries ?? []).map((e) => ({
    id: e.id,
    type: e.type as "income" | "expense" | "transfer",
    date: e.entry_date,
    category: e.category,
    status: e.status as "Posted" | "Reconciled" | "Reversed",
    lines: (e.journal_lines ?? []).map((l) => ({ account: l.account_id, amount: l.amount }))
  }));
  const liquidity = (accounts ?? []).reduce((s, a) => s + accountBalance(a.id, a.opening_balance, entriesForDomain), 0);
  const totalAssets = liquidity + (investments ?? []).reduce((s, i) => s + i.valuation, 0) + (assets ?? []).reduce((s, a) => s + a.value, 0);
  const totalBalance = deudas.reduce((s, d) => s + d.saldo, 0);
  const totalLiabilities = totalBalance + (liabilities ?? []).reduce((s, l) => s + l.value, 0);

  const filas = deudas.map((d) => ({
    d,
    r: resumenDeDeuda(d, d.pagos, d.ajustes),
    historia: historiaDeDeuda(d, d.pagos, d.ajustes, hoy),
    proyeccion: proyectarDeuda(d.saldo, d.tasa, d.minPayment, hoy)
  }));
  const aportado = filas.reduce((s, f) => s + f.r.aportado, 0);
  const avance = aportado + totalBalance > 0 ? Math.round((aportado / (aportado + totalBalance)) * 100) : 0;
  const totalMin = deudas.reduce((s, d) => s + d.minPayment, 0);
  const monthlyInterest = deudas.reduce((s, d) => s + (d.saldo * d.tasa) / 100 / 12, 0);
  const pendientes = filas.filter((f) => f.d.saldo > 0.01);
  const sinFin = pendientes.some((f) => f.proyeccion.meses === null);
  const libre = pendientes.length && !sinFin ? pendientes.map((f) => f.proyeccion.fechaFin!).sort().at(-1)! : null;

  const curva = filasDeCurva(
    curvaTotal(filas.map((f) => f.historia)),
    proyeccionTotal(pendientes.map((f) => f.proyeccion))
  );

  return (
    <div className="flex flex-col gap-3.5">
      <Card hero>
        <div className="text-xs" style={{ opacity: 0.85 }}>Te falta pagar</div>
        <div className="text-3xl font-black">{money(totalBalance, currency, locale)}</div>
        {deudas.length > 0 && (
          <>
            <div className="mt-2.5">
              <Progress pct={avance} />
            </div>
            <div className="flex justify-between mt-1.5 text-sm">
              <span>
                Has aportado <b>{money0(aportado, currency, locale)}</b>
              </span>
              <b>{avance}%</b>
            </div>
          </>
        )}
        <div className="flex justify-between mt-1.5 text-sm" style={{ opacity: 0.85 }}>
          <span>Patrimonio neto</span>
          <b>{money0(netWorth(totalAssets, totalLiabilities), currency, locale)}</b>
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-3.5">
        <div className="stat card" style={{ padding: 15 }}>
          <span className="text-xs" style={{ color: "var(--muted)" }}>Mínimo/mes</span>
          <b className="block text-lg">{money0(totalMin, currency, locale)}</b>
        </div>
        <div className="stat card" style={{ padding: 15 }}>
          <span className="text-xs" style={{ color: "var(--muted)" }}>Interés/mes</span>
          <b className="block text-lg">{money0(monthlyInterest, currency, locale)}</b>
        </div>
        <div className="stat card" style={{ padding: 15 }}>
          <span className="text-xs" style={{ color: "var(--muted)" }}>Libre de deudas</span>
          <b className="block text-lg" style={{ color: sinFin ? "var(--danger)" : undefined }}>
            {!pendientes.length ? "Ya" : sinFin ? "Nunca" : fdate(libre, locale)}
          </b>
        </div>
      </div>

      {curva.length >= 2 && (
        <Card>
          <div className="flex items-baseline justify-between mb-2">
            <h3 className="font-bold">Curva de todas</h3>
            <span className="text-xs" style={{ color: "var(--muted)" }}>Punteado: pagando el mínimo</span>
          </div>
          <DebtCurve data={curva} hoy={hoy} currency={currency} locale={locale} />
          {sinFin && (
            <p className="text-xs mt-2" style={{ color: "var(--danger)" }}>
              Con el pago mínimo, al menos una deuda no baja: el mínimo no cubre su interés.
            </p>
          )}
        </Card>
      )}

      <div className="flex items-center justify-between">
        <h3 className="font-bold">Deudas</h3>
        <DebtForm />
      </div>
      {!deudas.length && (
        <Card>
          <EmptyState icon="💳" text="Sin deudas registradas." />
        </Card>
      )}
      <div className="flex flex-col gap-2.5">
        {filas.map(({ d, r, proyeccion }) => (
          <Link key={d.id} href={`/debt/${d.id}`} className="card deuda-fila">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <b className="block truncate">{d.name}</b>
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  {d.tasa}% anual · mín {money0(d.minPayment, currency, locale)} · día {d.dueDay}
                </span>
              </div>
              <div className="text-right shrink-0">
                <b className="block">{money(d.saldo, currency, locale)}</b>
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  {d.saldo <= 0.01 ? "liquidada" : "restante"}
                </span>
              </div>
            </div>
            <div className="mt-2.5">
              <Progress pct={r.avancePct} />
            </div>
            <div className="flex justify-between mt-1.5 text-xs" style={{ color: "var(--muted)" }}>
              <span>
                Aportado {money0(r.aportado, currency, locale)} de {money0(r.aportado + d.saldo, currency, locale)}
              </span>
              <span>
                {d.saldo <= 0.01
                  ? `${r.avancePct}%`
                  : proyeccion.fechaFin
                    ? `Fin ${fdate(proyeccion.fechaFin, locale)}`
                    : "El mínimo no alcanza"}
              </span>
            </div>
          </Link>
        ))}
      </div>

      {deudas.length > 0 && (
        <DebtSimulator
          debts={deudas.map((d) => ({ id: d.id, name: d.name, balance: d.saldo, rate: d.tasa, minPayment: d.minPayment }))}
          currency={currency}
          locale={locale}
        />
      )}
    </div>
  );
}
