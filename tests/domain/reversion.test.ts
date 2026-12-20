import { test } from "node:test";
import assert from "node:assert/strict";
import { claveDeReversion, originalDeReversion, patronDeReversiones, devolucionADeuda } from "../../src/lib/domain/money/reversion.ts";
import { accountBalance, periodStats } from "../../src/lib/domain/money.ts";
import { totalSpentInRange } from "../../src/lib/domain/budget.ts";

const ID = "3f2b8c1e-1a2b-4c3d-8e9f-0123456789ab";

test("reverso: con el par en «Reversed», la cuenta vuelve a como estaba", () => {
  const original = { id: ID, type: "expense" as const, date: "2026-12-10", category: "Súper", status: "Reversed" as const, lines: [{ account: "c", amount: -500 }] };
  const reversion = { id: "r", type: "expense" as const, date: "2026-12-20", category: "Súper", status: "Reversed" as const, lines: [{ account: "c", amount: 500 }] };
  assert.equal(accountBalance("c", 1000, [original, reversion]), 1000);
  assert.deepEqual(periodStats([original, reversion], "2026-12-01"), { income: 0, expense: 0, transfers: 0, available: 0 });
  assert.equal(totalSpentInRange([original, reversion], { fromISO: "2026-12-01", toISO: "2026-12-31" }), 0);
});

test("reverso de una transferencia: tampoco se cuenta como transferencia", () => {
  const original = { id: ID, type: "transfer" as const, date: "2026-12-10", category: "Ahorro", status: "Reversed" as const, lines: [{ account: "a", amount: -300 }, { account: "b", amount: 300 }] };
  const reversion = { ...original, id: "r", lines: [{ account: "a", amount: 300 }, { account: "b", amount: -300 }] };
  assert.equal(accountBalance("a", 1000, [original, reversion]), 1000);
  assert.equal(accountBalance("b", 0, [original, reversion]), 0);
  assert.equal(periodStats([original, reversion], "2026-12-01").transfers, 0);
});

test("la clave de la reversión lleva al original", () => {
  assert.equal(originalDeReversion(claveDeReversion(ID, 1766200000000)), ID);
  assert.equal(originalDeReversion("Súper|2026-12-10|500"), null);
  assert.equal(originalDeReversion(null), null);
  assert.equal(patronDeReversiones(ID), `reversal-${ID}-%`);
});

test("eliminar un pago de deuda vivo lo devuelve a la deuda; uno reversado no", () => {
  assert.equal(devolucionADeuda({ status: "Posted", debtId: "d", lineas: [-750] }), 750);
  assert.equal(devolucionADeuda({ status: "Reconciled", debtId: "d", lineas: [-750] }), 750);
  assert.equal(devolucionADeuda({ status: "Reversed", debtId: "d", lineas: [-750] }), 0);
  assert.equal(devolucionADeuda({ status: "Posted", debtId: null, lineas: [-750] }), 0);
});
