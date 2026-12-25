-- Reverte a migration 9918 (fork AutoVenta): tira a fila do Marketplace e a
-- carroceria da ficha do veículo. ⚠️ Apaga o registro do que está publicado: o que
-- já está no Facebook continua lá e tem de ser tirado à mão.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9918_autoventa_marketplace.sql
-- ⚠️ Volte antes para uma versão do app anterior à 9918 (a de agora lê a coluna)
-- e tire o apêndice 9918 do baseline do fork, senão o próximo `update.sh` a recria.

drop table if exists public.autoventa_marketplace;
alter table public.catalog_vehicle_details drop column if exists carroceria;

notify pgrst, 'reload schema';
