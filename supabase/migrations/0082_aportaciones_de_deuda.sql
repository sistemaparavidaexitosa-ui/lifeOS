-- 0082 · Aportaciones y curva de una deuda (D-213)
--
-- Una deuda era UN número (`debts.balance`) que se sobreescribía. Los pagos ya
-- existían —un gasto del ledger con `journal_entries.debt_id` (FR-DEB-006,
-- ADR-016)— pero nadie los mostraba, y sin punto de partida no hay curva.
--
-- Aquí se añade:
--   · `debts.original_amount` y `debts.started_on`: de dónde parte la curva.
--     Ambos NULL en las deudas viejas: la app deriva el original como
--     saldo + pagos − cargos (curva-deuda.ts), que cuadra por construcción.
--   · `debt_adjustments`: lo que SUBE una deuda (intereses, comisiones, una
--     compra) o la corrige a mano. Los PAGOS siguen en el ledger: esta tabla
--     no es la `debt_payments` que ADR-016 prohíbe.
-- `debts.balance` sigue siendo el saldo que lee todo lo demás; un trigger le
-- aplica cada ajuste.

alter table public.debts
  add column if not exists original_amount numeric(20, 6) check (original_amount is null or original_amount >= 0),
  add column if not exists started_on date;

comment on column public.debts.original_amount is
  'D-213: monto con el que empezó la deuda. NULL = derivar como saldo + pagos − ajustes.';
comment on column public.debts.started_on is
  'D-213: desde cuándo existe la deuda. NULL = la fecha de alta (created_at).';

create table if not exists public.debt_adjustments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  debt_id     uuid not null references public.debts(id) on delete cascade,
  kind        text not null check (kind in ('cargo', 'ajuste')),
  -- Con signo: un cargo siempre sube (> 0); un ajuste puede bajar o subir.
  amount      numeric(20, 6) not null check (
                amount <> 0 and abs(amount) <= 1e12 and (kind = 'ajuste' or amount > 0)
              ),
  occurred_on date not null,
  note        text not null default '' check (char_length(note) <= 200),
  created_at  timestamptz not null default now()
);

create index if not exists idx_debt_adjustments_debt
  on public.debt_adjustments (debt_id, occurred_on, created_at);

alter table public.debt_adjustments enable row level security;

-- Sin `update`: un ajuste mal capturado se borra y se registra de nuevo.
drop policy if exists debt_adjustments_select on public.debt_adjustments;
create policy debt_adjustments_select on public.debt_adjustments
  for select using (user_id = auth.uid());

drop policy if exists debt_adjustments_insert on public.debt_adjustments;
create policy debt_adjustments_insert on public.debt_adjustments
  for insert with check (
    user_id = auth.uid()
    and exists (select 1 from public.debts d where d.id = debt_id and d.user_id = auth.uid())
  );

drop policy if exists debt_adjustments_delete on public.debt_adjustments;
create policy debt_adjustments_delete on public.debt_adjustments
  for delete using (user_id = auth.uid());

-- Los privilegios por defecto de Supabase dan TODO a `authenticated`: se
-- quita lo que no se usa (sin política de update la RLS ya lo frenaría).
revoke update, truncate, references, trigger on public.debt_adjustments from authenticated;
grant select, insert, delete on public.debt_adjustments to authenticated;
grant all privileges on public.debt_adjustments to service_role;
revoke all on public.debt_adjustments from anon;

comment on table public.debt_adjustments is
  'D-213: cargos (intereses, comisiones) y correcciones de una deuda. Los pagos viven en el ledger (journal_entries.debt_id).';

-- Cada ajuste mueve el saldo; borrarlo lo deshace. Nunca por debajo de 0,
-- igual que un pago en `postTransaction`. SECURITY INVOKER: corre con la RLS
-- de la dueña, que es quien puede escribir el ajuste.
create or replace function public.trg_debt_adjustments_saldo()
returns trigger
language plpgsql
security invoker
set search_path = public
as $fn$
begin
  if tg_op = 'INSERT' then
    update public.debts set balance = greatest(0, balance + new.amount) where id = new.debt_id;
  else
    update public.debts set balance = greatest(0, balance - old.amount) where id = old.debt_id;
  end if;
  return null;
end;
$fn$;

revoke execute on function public.trg_debt_adjustments_saldo() from public, anon;

drop trigger if exists trg_debt_adjustments_saldo on public.debt_adjustments;
create trigger trg_debt_adjustments_saldo
  after insert or delete on public.debt_adjustments
  for each row execute function public.trg_debt_adjustments_saldo();
