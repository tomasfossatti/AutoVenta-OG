-- Reverte a migration 9915 (fork AutoVenta): tira o registro das cotações e o
-- código do modelo da unidade. ⚠️ Apaga as cotações guardadas.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9915_autoventa_cotizaciones.sql
-- ⚠️ Volte antes para uma versão do app anterior à 9915, reverta a 9916 se ela
-- estiver aplicada (usa a mesma função) e tire o apêndice 9915 do baseline do
-- fork, senão o próximo `update.sh` a recria.

drop table if exists public.autoventa_cotizaciones;
drop function if exists public.fn_autoventa_financiacion_conferir();

alter table public.catalog_vehicle_details drop constraint if exists catalog_vehicle_details_codia_check;
alter table public.catalog_vehicle_details drop column if exists codia_para;
alter table public.catalog_vehicle_details drop column if exists codia;

notify pgrst, 'reload schema';
