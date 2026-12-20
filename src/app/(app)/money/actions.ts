"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/data/session";
import { round2 } from "@/lib/domain/budget.ts";
import { describeDbError } from "@/lib/supabase/errors";
import { todayForUser } from "@/lib/data/profile";
import { categoriaElegida } from "@/lib/domain/money/categorias.ts";
import { claveDeReversion, devolucionADeuda, originalDeReversion, patronDeReversiones } from "@/lib/domain/money/reversion.ts";

const accountSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["bank", "cash", "savings", "credit", "investment"]),
  currency: z.string().min(1),
  opening: z.coerce.number().default(0)
});

export async function createAccount(formData: FormData) {
  const parsed = accountSchema.parse({
    name: formData.get("name"),
    type: formData.get("type"),
    currency: formData.get("currency"),
    opening: formData.get("opening") ?? 0
  });

  const { supabase, user } = await requireUser();

  const { error } = await supabase.from("accounts").insert({
    user_id: user.id,
    name: parsed.name,
    type: parsed.type,
    currency: parsed.currency,
    opening_balance: round2(parsed.opening)
  });
  if (error) throw new Error(describeDbError(error));

  await supabase.from("audit_log").insert({ user_id: user.id, action: "account.create" });
  revalidatePath("/money");
}

const txnSchema = z.object({
  type: z.enum(["income", "expense", "transfer"]),
  amount: z.coerce.number().positive("Monto inválido"),
  memo: z.string().min(1, "Concepto requerido"),
  accountId: z.string().uuid(),
  accountToId: z.string().uuid().optional().or(z.literal("")),
  category: z.string().trim().max(80, "La categoría es demasiado larga.").optional(),
  categoryNew: z.string().trim().max(80, "La categoría es demasiado larga.").optional(),
  effectiveAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.")
    .optional(),
  familyMemberId: z.string().uuid().optional().or(z.literal("")),
  debtId: z.string().uuid().optional().or(z.literal(""))
});

/**
 * FR-MNY-002/003, BR-001/002/009: asiento balanceado. FR-DEB-006, BR-024: si
 * se vincula una deuda, reduce SOLO su saldo (reutiliza el ledger — ADR-016,
 * ninguna tabla de pagos paralela).
 */
export async function postTransaction(formData: FormData) {
  const parsed = txnSchema.parse({
    type: formData.get("type"),
    amount: formData.get("amount"),
    memo: formData.get("memo"),
    accountId: formData.get("accountId"),
    accountToId: formData.get("accountToId") ?? "",
    category: formData.get("category") ?? undefined,
    categoryNew: formData.get("categoryNew") ?? undefined,
    effectiveAt: formData.get("effectiveAt") || undefined,
    familyMemberId: formData.get("familyMemberId") ?? "",
    debtId: formData.get("debtId") ?? ""
  });

  const { supabase, user } = await requireUser();

  // D-223: la fecha es la del gasto, no la del registro: se puede anotar días
  // después y cae en SU quincena (quincenaFor sale de entry_date). El «hoy» por
  // defecto es el de la zona de la persona: el reloj del servidor es UTC y, de
  // noche en México, corría el gasto al día siguiente (y, el 15, de quincena).
  const hoy = await todayForUser();
  const effectiveAt = parsed.effectiveAt ?? hoy;
  if (effectiveAt > hoy) throw new Error("La fecha del movimiento no puede ser futura.");
  // D-223: sin categoría, un gasto es invisible para el análisis de gasto.
  // D-225: o se elige de la lista, o se agrega un concepto no planeado; si lo
  // escrito ya existe con otra forma, se usa el nombre que ya existe.
  let category = parsed.category ?? "";
  if (parsed.type === "expense") {
    const [{ data: cats }, { data: lineas }] = await Promise.all([
      supabase.from("categories").select("name"),
      supabase.from("budgets").select("category").eq("period", "current")
    ]);
    const existentes = [...(lineas ?? []).map((l) => l.category), ...(cats ?? []).map((c) => c.name)];
    category = categoriaElegida(category, parsed.categoryNew ?? "", existentes);
    if (!category) throw new Error("Elige una categoría para el gasto, o escribe el concepto no planeado.");
  }
  const amountMinor = round2(parsed.amount);
  const dedupeKey = `${parsed.memo}|${effectiveAt}|${amountMinor}`;
  const debtId = parsed.type === "expense" && parsed.debtId ? parsed.debtId : null;

  const { data: dup } = await supabase
    .from("journal_entries")
    .select("id")
    .eq("user_id", user.id)
    .eq("dedupe_key", dedupeKey)
    .neq("status", "Reversed")
    .limit(1);
  const status = dup && dup.length ? "Posted" : "Posted"; // BR-009: se marca "posible duplicado" en la UI, no bloquea

  const { data: entry, error: entryErr } = await supabase
    .from("journal_entries")
    .insert({
      user_id: user.id,
      type: parsed.type,
      memo: parsed.memo,
      entry_date: effectiveAt,
      effective_at: effectiveAt,
      category: parsed.type === "transfer" ? "Ahorro" : category || "Otros",
      status,
      dedupe_key: dedupeKey,
      family_member_id: parsed.familyMemberId || null,
      debt_id: debtId
    })
    .select()
    .single();
  if (entryErr || !entry) throw new Error(entryErr?.message ?? "No se pudo crear el asiento");

  let lines: { entry_id: string; account_id: string; amount: number }[];
  if (parsed.type === "income") {
    lines = [{ entry_id: entry.id, account_id: parsed.accountId, amount: amountMinor }];
  } else if (parsed.type === "expense") {
    lines = [{ entry_id: entry.id, account_id: parsed.accountId, amount: -amountMinor }];
  } else {
    if (!parsed.accountToId || parsed.accountToId === parsed.accountId) throw new Error("Selecciona cuentas distintas");
    lines = [
      { entry_id: entry.id, account_id: parsed.accountId, amount: -amountMinor },
      { entry_id: entry.id, account_id: parsed.accountToId, amount: amountMinor }
    ];
  }
  const { error: linesErr } = await supabase.from("journal_lines").insert(lines);
  if (linesErr) throw new Error(linesErr.message);

  // Una categoría escrita a mano entra al catálogo: la próxima vez sale en la
  // lista del formulario y el Centro la reconoce.
  if (parsed.type === "expense") {
    await supabase.from("categories").upsert({ user_id: user.id, name: category }, { onConflict: "user_id,name", ignoreDuplicates: true });
  }

  if (debtId) {
    const { data: debt } = await supabase.from("debts").select("balance").eq("id", debtId).single();
    if (debt) {
      await supabase.from("debts").update({ balance: round2(Math.max(0, debt.balance - amountMinor)) }).eq("id", debtId);
    }
  }

  await supabase.from("audit_log").insert({ user_id: user.id, action: "txn.post", object: entry.id, meta: { debtId, familyMemberId: parsed.familyMemberId || null } });
  revalidatePath("/money");
  revalidatePath("/money/budget");
  revalidatePath("/debt");
  revalidatePath("/home");
}

export async function reconcileEntry(entryId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("journal_entries").update({ status: "Reconciled", reconciled: true }).eq("id", entryId);
  if (error) throw new Error(describeDbError(error));
  revalidatePath("/money");
  revalidatePath("/money/budget");
}

/**
 * BR: un movimiento publicado se reversa con un asiento inverso. D-226: el
 * original y su reversión quedan AMBOS «Reversed» —un par que se anula—; antes
 * la reversión quedaba «Posted» y los saldos devolvían el dinero dos veces.
 */
export async function reverseEntry(entryId: string) {
  const { supabase, user } = await requireUser();
  const hoy = await todayForUser();

  const { data: entry } = await supabase.from("journal_entries").select("*, journal_lines(*)").eq("id", entryId).single();
  if (!entry) throw new Error("Movimiento no encontrado");
  // Un doble clic, o reversar una reversión, volvía a mover el dinero.
  if (entry.status === "Reversed") throw new Error("Este movimiento ya está reversado.");
  if (originalDeReversion(entry.dedupe_key)) throw new Error("Esto es una reversión: para deshacerla, elimínala.");

  const { data: marcado, error: marcaErr } = await supabase
    .from("journal_entries")
    .update({ status: "Reversed" })
    .eq("id", entryId)
    .neq("status", "Reversed")
    .select("id");
  if (marcaErr) throw new Error(describeDbError(marcaErr));
  if (!marcado?.length) throw new Error("Este movimiento ya está reversado.");

  if (entry.debt_id) {
    const amt = devolucionADeuda({ status: entry.status, debtId: entry.debt_id, lineas: (entry.journal_lines ?? []).map((l: { amount: number }) => l.amount) });
    const { data: debt } = await supabase.from("debts").select("balance").eq("id", entry.debt_id).single();
    if (debt) await supabase.from("debts").update({ balance: round2(debt.balance + amt) }).eq("id", entry.debt_id);
  }

  const { data: reversal, error: revErr } = await supabase
    .from("journal_entries")
    .insert({
      user_id: user.id,
      type: entry.type,
      memo: `Reversión: ${entry.memo}`,
      entry_date: hoy,
      effective_at: hoy,
      category: entry.category,
      status: "Reversed",
      dedupe_key: claveDeReversion(entryId, Date.now()),
      family_member_id: entry.family_member_id
    })
    .select()
    .single();
  if (revErr) throw new Error(describeDbError(revErr));
  if (reversal) {
    await supabase.from("journal_lines").insert((entry.journal_lines ?? []).map((l: { account_id: string; amount: number }) => ({ entry_id: reversal.id, account_id: l.account_id, amount: -l.amount })));
  }

  await supabase.from("audit_log").insert({ user_id: user.id, action: "txn.reverse", object: entryId });
  revalidarDinero();
}

/**
 * D-226: eliminar un registro (lo anotado por error). Se borra como si nunca
 * hubiera existido: si era pago de deuda vivo, el monto vuelve a la deuda; si
 * tenía reversión —o era una—, se borra el par completo.
 */
export async function deleteEntry(entryId: string) {
  const { supabase, user } = await requireUser();

  const { data: entry } = await supabase.from("journal_entries").select("*, journal_lines(*)").eq("id", entryId).single();
  if (!entry) throw new Error("Movimiento no encontrado");

  const originalId = originalDeReversion(entry.dedupe_key) ?? entry.id;
  const { data: original } =
    originalId === entry.id ? { data: entry } : await supabase.from("journal_entries").select("*, journal_lines(*)").eq("id", originalId).maybeSingle();

  if (original?.debt_id) {
    const amt = devolucionADeuda({ status: original.status, debtId: original.debt_id, lineas: (original.journal_lines ?? []).map((l: { amount: number }) => l.amount) });
    if (amt) {
      const { data: debt } = await supabase.from("debts").select("balance").eq("id", original.debt_id).single();
      if (debt) await supabase.from("debts").update({ balance: round2(debt.balance + amt) }).eq("id", original.debt_id);
    }
  }

  // Las líneas se van en cascada (journal_lines.entry_id … on delete cascade).
  const { error: revErr } = await supabase.from("journal_entries").delete().like("dedupe_key", patronDeReversiones(originalId));
  if (revErr) throw new Error(describeDbError(revErr));
  const { error } = await supabase.from("journal_entries").delete().in("id", [...new Set([originalId, entry.id])]);
  if (error) throw new Error(describeDbError(error));

  await supabase.from("audit_log").insert({ user_id: user.id, action: "txn.delete", object: `${entry.memo} · ${entry.entry_date}` });
  revalidarDinero();
}

function revalidarDinero() {
  revalidatePath("/money");
  revalidatePath("/money/budget");
  revalidatePath("/money/analisis");
  revalidatePath("/debt");
}
