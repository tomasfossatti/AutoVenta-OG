-- Reverte a migration 9908 (fork AutoVenta): tira o gatilho e as funções da
-- "Visita a la agencia", apaga o tipo onde ele nunca foi usado (onde há
-- agendamentos, ele fica INATIVO, para não perder o histórico), religa os três
-- tipos genéricos da 0185 e devolve à etapa o nome "Visita o test drive agendado"
-- onde ninguém a renomeou depois.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9908_autoventa_visita_a_la_agencia.sql
-- ⚠️ Tire também o apêndice 9908 do baseline do fork, senão o próximo
-- `update.sh` recria o tipo e o gatilho.

drop trigger if exists trg_zz_autoventa_visita_a_la_agencia on public.organizations;

update public.calendar_event_types t
   set is_active = false
 where t.slug = 'visita-a-la-agencia'
   and exists (select 1 from public.calendar_appointments a where a.event_type_id = t.id);

delete from public.calendar_event_types t
 where t.slug = 'visita-a-la-agencia'
   and not exists (select 1 from public.calendar_appointments a where a.event_type_id = t.id);

update public.calendar_event_types
   set is_active = true
 where slug in ('consulta', 'reuniao', 'atendimento')
   and not is_active;

update public.crm_stages
   set name = 'Visita o test drive agendado'
 where slug = 'visita_o_test_drive'
   and name = 'Visita agendada';

drop function if exists public.fn_autoventa_visita_en_la_org_nueva();
drop function if exists public.fn_autoventa_renombrar_etapa_de_visita(uuid);
drop function if exists public.fn_autoventa_semear_visita(uuid, uuid);
drop function if exists public.fn_autoventa_texto_del_recordatorio_de_visita();

notify pgrst, 'reload schema';
