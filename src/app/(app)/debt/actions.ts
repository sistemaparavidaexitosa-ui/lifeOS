"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/data/session";
import { describeDbError } from "@/lib/supabase/errors";
import { round2 } from "@/lib/domain/budget.ts";
import { postTransaction } from "../money/actions";

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");

const debtSchema = z.object({
  name: z.string().min(1),
  balance: z.coerce.number().min(0),
  rate: z.coerce.number().min(0),
  minPayment: z.coerce.number().min(0),
  dueDay: z.coerce.number().int().min(1).max(28),
  // D-213: de dónde parte la curva. Vacíos = no se tocan.
  originalAmount: z.union([z.literal(""), z.coerce.number().min(0)]).optional(),
  startedOn: z.union([z.literal(""), fecha]).optional()
});

function revalidarDeudas() {
  revalidatePath("/debt", "layout");
  revalidatePath("/money");
  revalidatePath("/home");
}

export async function upsertDebt(id: string | null, formData: FormData) {
  const parsed = debtSchema.parse({
    name: formData.get("name"),
    balance: formData.get("balance"),
    rate: formData.get("rate"),
    minPayment: formData.get("minPayment"),
    dueDay: formData.get("dueDay"),
    originalAmount: formData.get("originalAmount") ?? "",
    startedOn: formData.get("startedOn") ?? ""
  });

  const { supabase, user } = await requireUser();

  const original = parsed.originalAmount === "" || parsed.originalAmount === undefined ? null : round2(parsed.originalAmount);
  const desde = parsed.startedOn ? parsed.startedOn : null;
  const payload = { name: parsed.name, rate: parsed.rate, min_payment: parsed.minPayment, due_day: parsed.dueDay };

  if (id) {
    const { data: actual, error: readErr } = await supabase.from("debts").select("balance").eq("id", id).single();
    if (readErr || !actual) throw new Error(readErr ? describeDbError(readErr) : "Deuda no encontrada.");
    const extra: { original_amount?: number | null; started_on?: string | null } = {};
    if (formData.has("originalAmount")) extra.original_amount = original;
    if (formData.has("startedOn")) extra.started_on = desde;
    const { error } = await supabase.from("debts").update({ ...payload, ...extra }).eq("id", id);
    if (error) throw new Error(describeDbError(error));
    // D-213: cambiar el saldo a mano deja rastro como ajuste; el trigger lo aplica.
    const diferencia = round2(parsed.balance - Number(actual.balance));
    if (diferencia !== 0) {
      const { error: ajErr } = await supabase.from("debt_adjustments").insert({
        user_id: user.id,
        debt_id: id,
        kind: "ajuste",
        amount: diferencia,
        occurred_on: new Date().toISOString().slice(0, 10),
        note: "Saldo corregido a mano"
      });
      if (ajErr) throw new Error(describeDbError(ajErr));
    }
  } else {
    const { error } = await supabase.from("debts").insert({
      ...payload,
      balance: parsed.balance,
      original_amount: original ?? parsed.balance,
      started_on: desde,
      user_id: user.id
    });
    if (error) throw new Error(describeDbError(error));
  }
  revalidarDeudas();
}

export async function deleteDebt(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("debts").delete().eq("id", id);
  if (error) throw new Error(describeDbError(error));
  revalidarDeudas();
}

export type Resultado = { ok: true } | { ok: false; reason: string };

function motivo(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? "Datos inválidos.";
  return e instanceof Error ? e.message : "No se pudo guardar.";
}

const pagoSchema = z.object({
  accountId: z.string().uuid("Elige la cuenta de la que sale el pago."),
  amount: z.coerce.number().positive("Escribe cuánto pagaste."),
  date: fecha
});

/**
 * D-213: un pago desde la deuda ES un gasto en Money (ADR-016): sale de una
 * cuenta, cuenta en el presupuesto y baja el saldo. Reutiliza `postTransaction`.
 */
export async function registrarPago(debtId: string, formData: FormData): Promise<Resultado> {
  try {
    const parsed = pagoSchema.parse({ accountId: formData.get("accountId"), amount: formData.get("amount"), date: formData.get("date") });
    const supabase = await createClient();
    const { data: deuda } = await supabase.from("debts").select("name").eq("id", debtId).maybeSingle();
    if (!deuda) return { ok: false, reason: "Deuda no encontrada." };
    const fd = new FormData();
    fd.set("type", "expense");
    fd.set("amount", String(parsed.amount));
    fd.set("memo", `Pago · ${deuda.name}`);
    fd.set("accountId", parsed.accountId);
    fd.set("category", "Deudas");
    fd.set("effectiveAt", parsed.date);
    fd.set("debtId", debtId);
    await postTransaction(fd);
  } catch (e) {
    return { ok: false, reason: motivo(e) };
  }
  revalidarDeudas();
  return { ok: true };
}

const cargoSchema = z.object({
  amount: z.coerce.number().positive("Escribe el monto del cargo."),
  date: fecha,
  note: z.string().max(200).default("")
});

/** D-213: intereses, comisiones o una compra: la deuda sube. */
export async function registrarCargo(debtId: string, formData: FormData): Promise<Resultado> {
  try {
    const parsed = cargoSchema.parse({ amount: formData.get("amount"), date: formData.get("date"), note: formData.get("note") ?? "" });
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("debt_adjustments").insert({
      user_id: user.id,
      debt_id: debtId,
      kind: "cargo",
      amount: round2(parsed.amount),
      occurred_on: parsed.date,
      note: parsed.note
    });
    if (error) return { ok: false, reason: describeDbError(error) };
  } catch (e) {
    return { ok: false, reason: motivo(e) };
  }
  revalidarDeudas();
  return { ok: true };
}

/** Borrar un cargo o ajuste deshace su efecto en el saldo (trigger). */
export async function borrarAjuste(id: string): Promise<Resultado> {
  const supabase = await createClient();
  const { error } = await supabase.from("debt_adjustments").delete().eq("id", id);
  if (error) return { ok: false, reason: describeDbError(error) };
  revalidarDeudas();
  return { ok: true };
}

/** FR-DEB-008: guarda el escenario editado (deuda, meses, monto) para consulta posterior. No ejecuta pagos (NG-003). */
export async function saveDebtScenario(debtId: string, monthlyAmount: number) {
  const { supabase, user } = await requireUser();

  await supabase.from("audit_log").insert({ user_id: user.id, action: "debt.simulate.save", object: debtId, meta: { monthlyAmount } });
}

/** FR-DEB-005: registra la aceptación auditada de un plan "IA Optimizada" sin ejecutar pagos. */
export async function acceptAiDebtPlan(chosen: string, extra: number) {
  const { supabase, user } = await requireUser();

  await supabase.from("audit_log").insert({ user_id: user.id, action: "debt.ai.plan", meta: { chosen, extra } });
}
