-- 0051_aportaciones_de_deuda.sql — pgTAP: migración 0082 (D-213).
--
-- Lo que se prueba: que un cargo sube el saldo y borrarlo lo deshace, que un
-- ajuste negativo baja sin pasar de 0, que un cargo no puede ser negativo, y
-- que nadie ve ni escribe los ajustes de otra persona.

begin;
select plan(12);

insert into auth.users (id, instance_id, aud, role, email) values
  ('d8111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'deuda-duena@test.local'),
  ('d8222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'deuda-otra@test.local')
on conflict (id) do nothing;

insert into public.profiles (user_id, name) values
  ('d8111111-1111-4111-8111-111111111111', 'Dueña Deuda'),
  ('d8222222-2222-4222-8222-222222222222', 'Otra Deuda')
on conflict (user_id) do nothing;

select ok(not has_table_privilege('anon', 'public.debt_adjustments', 'select'), 'anon no puede leer debt_adjustments');
select ok(not has_table_privilege('authenticated', 'public.debt_adjustments', 'update'), 'nadie edita un ajuste: se borra y se registra');

select set_config('request.jwt.claims', json_build_object('sub', 'd8111111-1111-4111-8111-111111111111', 'role', 'authenticated')::text, true);
set local role authenticated;

insert into public.debts (id, user_id, name, balance, rate, original_amount, started_on) values
  ('d8000001-0000-4000-8000-000000000001', 'd8111111-1111-4111-8111-111111111111', 'Tarjeta', 1000, 24, 1500, '2026-01-01');

select is((select original_amount from public.debts where id = 'd8000001-0000-4000-8000-000000000001'), 1500::numeric, 'guarda el monto original');

insert into public.debt_adjustments (id, user_id, debt_id, kind, amount, occurred_on, note) values
  ('d8a00001-0000-4000-8000-000000000001', 'd8111111-1111-4111-8111-111111111111', 'd8000001-0000-4000-8000-000000000001', 'cargo', 50, '2026-02-01', 'Intereses');
select is((select balance from public.debts where id = 'd8000001-0000-4000-8000-000000000001'), 1050::numeric, 'un cargo sube el saldo');

delete from public.debt_adjustments where id = 'd8a00001-0000-4000-8000-000000000001';
select is((select balance from public.debts where id = 'd8000001-0000-4000-8000-000000000001'), 1000::numeric, 'borrar el cargo lo deshace');

insert into public.debt_adjustments (user_id, debt_id, kind, amount, occurred_on) values
  ('d8111111-1111-4111-8111-111111111111', 'd8000001-0000-4000-8000-000000000001', 'ajuste', -200, '2026-02-02');
select is((select balance from public.debts where id = 'd8000001-0000-4000-8000-000000000001'), 800::numeric, 'un ajuste negativo baja el saldo');

insert into public.debt_adjustments (user_id, debt_id, kind, amount, occurred_on) values
  ('d8111111-1111-4111-8111-111111111111', 'd8000001-0000-4000-8000-000000000001', 'ajuste', -5000, '2026-02-03');
select is((select balance from public.debts where id = 'd8000001-0000-4000-8000-000000000001'), 0::numeric, 'nunca por debajo de 0');

select throws_ok(
  $$insert into public.debt_adjustments (user_id, debt_id, kind, amount, occurred_on) values
    ('d8111111-1111-4111-8111-111111111111', 'd8000001-0000-4000-8000-000000000001', 'cargo', -10, '2026-02-04')$$,
  '23514',
  null,
  'un cargo negativo no entra'
);
select throws_ok(
  $$insert into public.debt_adjustments (user_id, debt_id, kind, amount, occurred_on) values
    ('d8111111-1111-4111-8111-111111111111', 'd8000001-0000-4000-8000-000000000001', 'ajuste', 0, '2026-02-04')$$,
  '23514',
  null,
  'un ajuste de 0 no es nada'
);

-- La otra persona.
select set_config('request.jwt.claims', json_build_object('sub', 'd8222222-2222-4222-8222-222222222222', 'role', 'authenticated')::text, true);

select is((select count(*)::int from public.debt_adjustments), 0, 'no ve los ajustes de otra');
select throws_ok(
  $$insert into public.debt_adjustments (user_id, debt_id, kind, amount, occurred_on) values
    ('d8222222-2222-4222-8222-222222222222', 'd8000001-0000-4000-8000-000000000001', 'cargo', 999, '2026-02-05')$$,
  '42501',
  null,
  'no carga en la deuda de otra'
);

reset role;
select is((select balance from public.debts where id = 'd8000001-0000-4000-8000-000000000001'), 0::numeric, 'el saldo de la dueña no se movió');

select * from finish();
rollback;
