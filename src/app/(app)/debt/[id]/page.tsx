import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/data/session";
import { getUserTimeZone } from "@/lib/data/profile";
import { todayInTimeZone } from "@/lib/domain/datetime.ts";
import { Card, EmptyState, Progress, Stat } from "@/components/ui";
import { money, fdate } from "@/lib/format";
import { historiaDeDeuda, proyectarDeuda, resumenDeDeuda } from "@/lib/domain/money/curva-deuda.ts";
import { leerDeuda } from "@/lib/money/deudas";
import DebtForm from "../DebtForm";
import CurvaDeDeuda from "./CurvaDeDeuda";
import RegistrarEnDeuda from "./RegistrarEnDeuda";
import MovimientosDeDeuda, { type MovimientoDeDeuda } from "./MovimientosDeDeuda";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Una deuda: lo aportado, lo que falta, su curva y dónde registrar lo siguiente (D-213). */
export default async function DeudaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const supabase = await createClient();

  const [deuda, { data: profile }, { data: cuentas }, zona] = await Promise.all([
    leerDeuda(supabase, id),
    supabase.from("profiles").select("currency, locale").eq("user_id", user.id).single(),
    supabase.from("accounts").select("id, name").order("created_at"),
    getUserTimeZone()
  ]);
  if (!deuda) notFound();
  const currency = profile?.currency ?? "MXN";
  const locale = profile?.locale ?? "es-MX";
  const hoy = todayInTimeZone(zona);

  const r = resumenDeDeuda(deuda, deuda.pagos, deuda.ajustes);
  const historia = historiaDeDeuda(deuda, deuda.pagos, deuda.ajustes, hoy);
  const conMinimo = proyectarDeuda(deuda.saldo, deuda.tasa, deuda.minPayment, hoy);

  const movimientos: MovimientoDeDeuda[] = [
    ...deuda.pagos.map((p) => ({ id: p.id, fecha: p.fecha, monto: -p.monto, tipo: "pago" as const, nota: p.nota })),
    ...deuda.ajustes.map((a) => ({ id: a.id, fecha: a.fecha, monto: a.monto, tipo: a.tipo, nota: a.nota })),
    ...(r.pagadoAntes > 0 ? [{ id: "antes", fecha: deuda.alta, monto: -r.pagadoAntes, tipo: "antes" as const, nota: "" }] : [])
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));

  const liquidada = deuda.saldo <= 0.01;

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between text-sm">
        <Link href="/debt" style={{ color: "var(--muted)" }}>← Deudas</Link>
        <DebtForm
          debt={{
            id: deuda.id,
            name: deuda.name,
            balance: deuda.saldo,
            rate: deuda.tasa,
            minPayment: deuda.minPayment,
            dueDay: deuda.dueDay,
            originalAmount: deuda.originalAmount,
            startedOn: deuda.startedOn
          }}
        />
      </div>

      <Card hero>
        <div className="text-xs" style={{ opacity: 0.85 }}>
          {deuda.name} · {deuda.tasa}% anual · día {deuda.dueDay}
        </div>
        <div className="text-xs mt-2" style={{ opacity: 0.85 }}>{liquidada ? "Liquidada" : "Te falta"}</div>
        <div className="text-3xl font-black">{money(deuda.saldo, currency, locale)}</div>
        <div className="mt-2.5">
          <Progress pct={r.avancePct} />
        </div>
        <div className="flex justify-between mt-1.5 text-sm">
          <span>
            Aportado <b>{money(r.aportado, currency, locale)}</b>
          </span>
          <b>{r.avancePct}%</b>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3.5">
        <Stat label="Monto original" value={money(r.original, currency, locale)} />
        <Stat label="Cargos e intereses" value={money(r.cargos, currency, locale)} kind={r.cargos > 0 ? "warn" : undefined} />
        <Stat label="Pago mínimo" value={money(deuda.minPayment, currency, locale)} />
        <Stat
          label="Liquidación con el mínimo"
          value={liquidada ? "—" : conMinimo.fechaFin ? fdate(conMinimo.fechaFin, locale) : "No se liquida"}
          kind={!liquidada && !conMinimo.fechaFin ? "bad" : undefined}
        />
      </div>

      <Card>
        <h3 className="font-bold mb-2">Curva</h3>
        <CurvaDeDeuda
          historia={historia}
          saldo={deuda.saldo}
          tasa={deuda.tasa}
          pagoMinimo={deuda.minPayment}
          hoy={hoy}
          currency={currency}
          locale={locale}
        />
      </Card>

      {!liquidada && (
        <Card>
          <h3 className="font-bold mb-2">Registrar</h3>
          <RegistrarEnDeuda debtId={deuda.id} hoy={hoy} cuentas={cuentas ?? []} pagoSugerido={deuda.minPayment} />
        </Card>
      )}

      <Card>
        <h3 className="font-bold mb-2">Aportaciones y cargos</h3>
        {movimientos.length ? (
          <MovimientosDeDeuda movimientos={movimientos} currency={currency} locale={locale} />
        ) : (
          <EmptyState icon="🧾" text="Aún no hay aportaciones. Registra la primera arriba." />
        )}
      </Card>
    </div>
  );
}
