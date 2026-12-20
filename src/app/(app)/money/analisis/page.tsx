import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Card, EmptyState } from "@/components/ui";
import { money0 } from "@/lib/format";
import { quincenaFor, quincenaFromKey } from "@/lib/domain/quincena.ts";
import { analizarGasto, gastosDelLedger, HISTORIAL_MINIMO, SIN_CATEGORIA, type Reparto } from "@/lib/domain/money/analisis-gasto.ts";
import { todayForUser } from "@/lib/data/profile";
import { getSessionUser } from "@/lib/data/session";
import QuincenaSwitcher from "../budget/QuincenaSwitcher";

// D-224: el comportamiento de gasto, lea o no del presupuesto. Todo sale de
// `analizarGasto` (puro, sin IA); esta página solo lo pinta.
export default async function AnalisisDeGastoPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const supabase = await createClient();
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const { q } = await searchParams;
  const hoy = await todayForUser();
  const vigente = quincenaFor(hoy);
  const quincena = (q ? quincenaFromKey(q) : null) ?? vigente;

  const [{ data: profile }, { data: entries }, { data: budgets }, { data: miembros }] = await Promise.all([
    supabase.from("profiles").select("currency, locale").eq("user_id", user.id).single(),
    supabase.from("journal_entries").select("id, type, entry_date, category, status, memo, debt_id, family_member_id, journal_lines(account_id, amount)").eq("type", "expense"),
    supabase.from("budgets").select("category").eq("period", "current"),
    supabase.from("family_members").select("id, name")
  ]);
  if (!profile) throw new Error("Perfil no encontrado.");
  const fmt = (n: number) => money0(n, profile.currency, profile.locale);
  // Bajo cada barra del gráfico no cabe la cifra entera: «$10 mil».
  const compacto = (n: number) =>
    new Intl.NumberFormat(profile.locale, { style: "currency", currency: profile.currency, notation: "compact", maximumFractionDigits: 1 }).format(n);

  const gastos = gastosDelLedger(
    (entries ?? []).map((e) => ({
      id: e.id,
      type: e.type as "income" | "expense" | "transfer",
      date: e.entry_date,
      category: e.category,
      status: e.status as "Posted" | "Reconciled" | "Reversed",
      memo: e.memo,
      debtId: e.debt_id,
      familyMemberId: e.family_member_id,
      lines: (e.journal_lines ?? []).map((l) => ({ account: l.account_id, amount: l.amount }))
    }))
  );
  const a = analizarGasto({
    gastos,
    quincena,
    hoy,
    presupuestadas: (budgets ?? []).map((b) => b.category),
    miembros: new Map((miembros ?? []).map((m) => [m.id, m.name]))
  });

  const encabezado = (
    <div className="flex items-center justify-between" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
      <QuincenaSwitcher current={quincena} isCurrent={quincena.key === vigente.key} base="/money/analisis" />
      <span className="text-xs" style={{ color: "var(--muted)" }}>
        Todos tus gastos, estén o no en el presupuesto.
      </span>
    </div>
  );

  if (!gastos.length) {
    return (
      <div className="flex flex-col gap-3.5">
        {encabezado}
        <Card>
          <EmptyState icon="📊" text="Aún no hay gastos registrados. Anótalos en Dashboard o díselos al Centro («ayer gasté 250 en gasolina»)." />
        </Card>
      </div>
    );
  }

  const maxSerie = Math.max(...a.serie.map((s) => s.total), 1);
  const maxCat = Math.max(...a.categorias.map((c) => c.total), 1);
  // D-225: las categorías sin línea en el presupuesto son las subcategorías de lo no planeado.
  const noPlaneadas = a.categorias.filter((c) => !c.presupuestada && c.nombre !== SIN_CATEGORIA);

  return (
    <div className="flex flex-col gap-3.5">
      {encabezado}

      {/* Lo principal: cuánto, contra qué, y a qué ritmo. */}
      <div className="grid md:grid-cols-3 gap-3.5">
        <Card hero>
          <div className="text-xs" style={{ opacity: 0.85 }}>
            Gasto {a.vigente ? "hasta hoy" : "de la quincena"}
          </div>
          <div className="text-3xl font-black">{fmt(a.total)}</div>
          <div className="text-xs mt-1" style={{ opacity: 0.85 }}>
            {a.n} {a.n === 1 ? "gasto" : "gastos"} · ticket promedio {fmt(a.ticket)}
          </div>
        </Card>
        <Card>
          <div className="text-xs" style={{ color: "var(--muted)" }}>
            Contra tu costumbre{a.corteDia ? ` · al día ${a.corteDia}` : ""}
          </div>
          {a.promedio === null ? (
            <p className="text-sm mt-1">Aún no hay quincenas anteriores para comparar.</p>
          ) : (
            <>
              <div className="text-xl font-bold">
                <Delta valor={a.delta} />
              </div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                {a.corteDia
                  ? `A estas alturas solías llevar ${fmt(a.promedio)} (promedio de ${a.historial} ${a.historial === 1 ? "quincena" : "quincenas"} al mismo día).`
                  : `Promedio de ${a.historial} ${a.historial === 1 ? "quincena anterior" : "quincenas anteriores"}: ${fmt(a.promedio)}.`}
              </div>
            </>
          )}
        </Card>
        <Card>
          <div className="text-xs" style={{ color: "var(--muted)" }}>
            {a.ritmo ? `A este paso · día ${a.ritmo.dia} de ${a.ritmo.dias}` : "Cierre"}
          </div>
          {a.ritmo ? (
            <>
              <div className="text-xl font-bold">Cerrarías en {fmt(a.ritmo.proyeccion)}</div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                {a.promedioCompleto !== null ? (
                  <>
                    Una quincena completa suele costarte {fmt(a.promedioCompleto)}: <Delta valor={a.ritmo.deltaProyeccion} chico />.
                  </>
                ) : (
                  "Sin quincenas anteriores para comparar el cierre."
                )}
              </div>
            </>
          ) : (
            <p className="text-sm mt-1">Quincena cerrada: {fmt(a.total)} en total.</p>
          )}
        </Card>
      </div>

      {a.historialCorto && (
        <div className="chip warn" style={{ alignSelf: "flex-start" }}>
          ⚠ Con {a.historial} {a.historial === 1 ? "quincena" : "quincenas"} de historial, las comparaciones son orientativas (lo fiable empieza en {HISTORIAL_MINIMO}).
        </div>
      )}

      {a.serie.length > 1 && (
        <Card>
          <h3 className="font-bold">Quincena por quincena</h3>
          <p className="text-xs mb-2" style={{ color: "var(--muted)" }}>
            La barra clara es {quincena.label.toLowerCase()}: {fmt(a.total)}
            {a.vigente ? " (en curso)" : ""}.
          </p>
          <div role="img" aria-label="Gasto por quincena" style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 120 }}>
            {a.serie.map((s) => (
              <div key={s.key} title={`${s.label}: ${fmt(s.total)}`} style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center" }}>
                <div style={{ width: "100%", maxWidth: 36, height: `${Math.max(2, (s.total / maxSerie) * 90)}%`, background: s.vista ? "var(--accent)" : "var(--accent2)", borderRadius: "4px 4px 0 0" }} />
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
            {a.serie.map((s) => (
              <span key={s.key} className="text-xs" style={{ flex: 1, minWidth: 0, textAlign: "center", color: s.vista ? undefined : "var(--muted)", fontWeight: s.vista ? 700 : 400, lineHeight: 1.3 }}>
                {s.key.slice(5, 7)}·{s.key.endsWith("Q1") ? "1" : "2"}
                <br />
                <span style={{ fontWeight: 400, color: "var(--muted)" }}>{compacto(s.total)}</span>
              </span>
            ))}
          </div>
          <table className="sr-only">
            <tbody>
              {a.serie.map((s) => (
                <tr key={s.key}>
                  <td>{s.label}</td>
                  <td>{fmt(s.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card>
        <h3 className="font-bold">¿A dónde se va?</h3>
        <p className="text-xs mb-2" style={{ color: "var(--muted)" }}>
          Por categoría, contra lo que sueles gastar en ella por quincena.
        </p>
        {!a.categorias.length && <p className="text-sm">Sin gastos en esta quincena.</p>}
        <div className="flex flex-col gap-2.5">
          {a.categorias.map((c) => (
            <div key={c.nombre} title={`${c.nombre}: ${fmt(c.total)} · ${c.n} ${c.n === 1 ? "gasto" : "gastos"}`}>
              <div className="flex justify-between text-sm" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span>
                  <b>{c.nombre}</b>{" "}
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    {Math.round(c.pct)}% · {c.n} {c.n === 1 ? "gasto" : "gastos"}
                    {!c.presupuestada && c.nombre !== SIN_CATEGORIA ? " · no planeado" : ""}
                  </span>
                </span>
                <b>{fmt(c.total)}</b>
              </div>
              <Barra pct={(c.total / maxCat) * 100} />
              {c.promedio !== null && (
                <div className="text-xs" style={{ color: "var(--muted)" }}>
                  {c.promedio === 0 ? (
                    a.corteDia ? "Antes no gastabas aquí a estas alturas." : "Antes no gastabas aquí."
                  ) : (
                    <>
                      {a.corteDia ? `Al día ${a.corteDia} solías llevar` : "De costumbre"} {fmt(c.promedio)} <Delta valor={c.delta} chico />
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        {a.sinCategoria > 0 && (
          <p className="text-xs mt-3" style={{ color: "var(--muted)" }}>
            {fmt(a.sinCategoria)} están sin categoría (gastos anteriores a que fuera obligatoria): no dicen a dónde se fue ese dinero.
          </p>
        )}
      </Card>

      <div className="grid md:grid-cols-2 gap-3.5">
        <Card>
          <h3 className="font-bold">Lo que se repite</h3>
          <p className="text-xs mb-2" style={{ color: "var(--muted)" }}>
            Conceptos que aparecen 3 veces o más en las últimas {a.historial + 1} quincenas. Lo chico y frecuente suma más de lo que parece.
          </p>
          {!a.repetidos.length && <p className="text-sm">Nada se repite todavía. Usar el mismo concepto («Café», «Uber») ayuda a verlo.</p>}
          {a.repetidos.map((r) => (
            <div key={r.concepto} className="py-2" style={{ borderTop: "1px solid var(--line)" }}>
              <div className="flex justify-between text-sm" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <b>{r.concepto}</b>
                <b>{fmt(r.total)}</b>
              </div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                {r.n} veces · {fmt(r.ticket)} cada una · ≈ {fmt(r.porQuincena)} por quincena · {r.categoria}
              </div>
            </div>
          ))}
        </Card>

        <Card>
          <h3 className="font-bold">¿Cuándo gastas?</h3>
          <p className="text-xs mb-2" style={{ color: "var(--muted)" }}>
            En las últimas {a.historial + 1} quincenas.
          </p>
          <Repartos titulo="Momento de la quincena" filas={a.porTramo} fmt={fmt} />
          <div className="mt-3" />
          <Repartos titulo="Día de la semana" filas={a.porDiaSemana} fmt={fmt} />
        </Card>
      </div>

      <div className="grid md:grid-cols-2 gap-3.5">
        <Card>
          <h3 className="font-bold mb-2">¿Para qué y para quién?</h3>
          <div className="grid grid-cols-2 gap-2.5 mb-3">
            <Mini etiqueta="Consumo" valor={fmt(a.deuda.consumo)} />
            <Mini etiqueta="Pago de deudas" valor={fmt(a.deuda.deuda)} />
          </div>
          {a.porMiembro.length > 1 ? <Repartos titulo="Por persona" filas={a.porMiembro} fmt={fmt} /> : <p className="text-xs" style={{ color: "var(--muted)" }}>Todo el gasto de la quincena es del titular / hogar.</p>}
        </Card>

        <Card>
          <h3 className="font-bold">No planeado</h3>
          <p className="text-xs mb-2" style={{ color: "var(--muted)" }}>
            Gasto en categorías sin línea en tu presupuesto, por subcategoría.
          </p>
          <div className="text-xl font-bold">{fmt(a.fueraDePresupuesto.total)}</div>
          {noPlaneadas.length ? (
            <div className="flex flex-col gap-1 mt-2" style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
              {noPlaneadas.map((c) => (
                <div key={c.nombre} className="flex justify-between text-sm" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>
                    {c.nombre}{" "}
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      · {c.n} {c.n === 1 ? "gasto" : "gastos"}
                    </span>
                  </span>
                  <b>{fmt(c.total)}</b>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm mt-1">Todo lo que gastaste tiene línea en el presupuesto.</p>
          )}
          <Link href="/money/budget" className="btn-ghost btn-sm mt-2" style={{ display: "inline-block", marginTop: 8 }}>
            Ir al presupuesto
          </Link>
        </Card>
      </div>
    </div>
  );
}

/** Más gasto que de costumbre se marca con flecha y palabra, no solo con color. */
function Delta({ valor, sufijo = "que de costumbre", chico = false }: { valor: number | null; sufijo?: string; chico?: boolean }) {
  // Sin referencia (la categoría no tenía gasto antes): nada que comparar.
  if (valor === null) return <span style={{ color: "var(--muted)" }}>sin referencia</span>;
  const igual = Math.abs(valor) < 5;
  const color = igual ? "var(--muted)" : valor > 0 ? "var(--danger)" : "var(--ok)";
  const texto = igual ? `≈ igual ${sufijo}` : `${valor > 0 ? "↑" : "↓"} ${Math.abs(Math.round(valor))}% ${valor > 0 ? "más" : "menos"} ${sufijo}`;
  return <span style={{ color, fontSize: chico ? "inherit" : undefined }}>{texto}</span>;
}

function Barra({ pct }: { pct: number }) {
  return (
    <div style={{ height: 8, background: "var(--surface2)", borderRadius: 4, overflow: "hidden", marginTop: 4 }}>
      <div style={{ width: `${Math.max(1, Math.min(100, pct))}%`, height: "100%", background: "var(--accent)", borderRadius: 4 }} />
    </div>
  );
}

function Repartos({ titulo, filas, fmt }: { titulo: string; filas: Reparto[]; fmt: (n: number) => string }) {
  const max = Math.max(...filas.map((f) => f.total), 1);
  return (
    <div>
      <div className="text-xs font-bold mb-1">{titulo}</div>
      {filas.map((f) => (
        <div key={f.etiqueta} title={`${f.etiqueta}: ${fmt(f.total)} (${f.pct}%)`} className="text-xs" style={{ display: "grid", gridTemplateColumns: "92px 1fr 44px", alignItems: "center", gap: 8, padding: "3px 0" }}>
          <span>{f.etiqueta}</span>
          <Barra pct={(f.total / max) * 100} />
          <span style={{ textAlign: "right", color: "var(--muted)" }}>{Math.round(f.pct)}%</span>
        </div>
      ))}
    </div>
  );
}

function Mini({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="text-xs" style={{ color: "var(--muted)" }}>
        {etiqueta}
      </div>
      <b>{valor}</b>
    </div>
  );
}
