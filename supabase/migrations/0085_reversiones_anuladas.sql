-- D-226: una reversión y su original son un par que se anula; los dos quedan
-- en 'Reversed' y ningún cálculo cuenta ninguno.
--
-- Hasta aquí la reversión se guardaba 'Posted' con las líneas invertidas. Los
-- saldos ignoran lo 'Reversed' (el original) pero sumaban la reversión, así que
-- el dinero se devolvía dos veces (cuenta 1000, gasto 500, reverso → 1500).
-- Esto corrige las reversiones ya hechas. Solo datos; no cambia el esquema.
update public.journal_entries
   set status = 'Reversed'
 where dedupe_key like 'reversal-%'
   and status <> 'Reversed';
