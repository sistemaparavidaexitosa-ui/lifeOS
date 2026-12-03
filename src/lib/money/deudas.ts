// src/lib/money/deudas.ts
// Las deudas con sus pagos (ledger) y ajustes, bajo la RLS de quien pregunta
// (D-213). SERVIDOR. Una sola lectura para la lista y el detalle.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { AjusteDeDeuda, DeudaParaCurva, PagoDeDeuda } from "@/lib/domain/money/curva-deuda.ts";

type Db = SupabaseClient<Database>;

export interface DeudaConMovimientos extends DeudaParaCurva {
  id: string;
  name: string;
  minPayment: number;
  dueDay: number;
  startedOn: string | null;
  originalAmount: number | null;
  pagos: PagoDeDeuda[];
  ajustes: AjusteDeDeuda[];
}

const COLUMNAS = "id, name, balance, rate, min_payment, due_day, original_amount, started_on, created_at";

/** Un pago es un gasto con `debt_id`; reversado no cuenta. El monto, de sus líneas. */
async function leerPagos(supabase: Db, ids: string[]): Promise<Map<string, PagoDeDeuda[]>> {
  const porDeuda = new Map<string, PagoDeDeuda[]>();
  if (!ids.length) return porDeuda;
  const { data, error } = await supabase
    .from("journal_entries")
    .select("id, debt_id, entry_date, memo, status, journal_lines(amount)")
    .in("debt_id", ids)
    .neq("status", "Reversed");
  if (error) throw new Error(error.message);
  for (const e of data ?? []) {
    if (!e.debt_id) continue;
    const monto = Math.abs((e.journal_lines ?? []).reduce((s, l) => s + Number(l.amount), 0));
    if (monto <= 0) continue;
    const lista = porDeuda.get(e.debt_id) ?? [];
    lista.push({ id: e.id, fecha: e.entry_date, monto, nota: e.memo });
    porDeuda.set(e.debt_id, lista);
  }
  return porDeuda;
}

async function leerAjustes(supabase: Db, ids: string[]): Promise<Map<string, AjusteDeDeuda[]>> {
  const porDeuda = new Map<string, AjusteDeDeuda[]>();
  if (!ids.length) return porDeuda;
  const { data, error } = await supabase
    .from("debt_adjustments")
    .select("id, debt_id, kind, amount, occurred_on, note")
    .in("debt_id", ids)
    .order("occurred_on");
  if (error) throw new Error(error.message);
  for (const a of data ?? []) {
    const lista = porDeuda.get(a.debt_id) ?? [];
    lista.push({ id: a.id, fecha: a.occurred_on, monto: Number(a.amount), tipo: a.kind as "cargo" | "ajuste", nota: a.note });
    porDeuda.set(a.debt_id, lista);
  }
  return porDeuda;
}

type Fila = {
  id: string;
  name: string;
  balance: number;
  rate: number;
  min_payment: number;
  due_day: number;
  original_amount: number | null;
  started_on: string | null;
  created_at: string;
};

function armar(d: Fila, pagos: Map<string, PagoDeDeuda[]>, ajustes: Map<string, AjusteDeDeuda[]>): DeudaConMovimientos {
  const alta = d.created_at.slice(0, 10);
  return {
    id: d.id,
    name: d.name,
    saldo: Number(d.balance),
    original: d.original_amount === null ? null : Number(d.original_amount),
    originalAmount: d.original_amount === null ? null : Number(d.original_amount),
    startedOn: d.started_on,
    desde: d.started_on ?? alta,
    alta,
    tasa: Number(d.rate),
    minPayment: Number(d.min_payment),
    dueDay: d.due_day,
    pagos: pagos.get(d.id) ?? [],
    ajustes: ajustes.get(d.id) ?? []
  };
}

export async function leerDeudas(supabase: Db): Promise<DeudaConMovimientos[]> {
  const { data, error } = await supabase.from("debts").select(COLUMNAS).order("created_at");
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Fila[];
  const ids = filas.map((d) => d.id);
  const [pagos, ajustes] = await Promise.all([leerPagos(supabase, ids), leerAjustes(supabase, ids)]);
  return filas.map((d) => armar(d, pagos, ajustes));
}

export async function leerDeuda(supabase: Db, id: string): Promise<DeudaConMovimientos | null> {
  const { data, error } = await supabase.from("debts").select(COLUMNAS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const [pagos, ajustes] = await Promise.all([leerPagos(supabase, [id]), leerAjustes(supabase, [id])]);
  return armar(data as Fila, pagos, ajustes);
}
