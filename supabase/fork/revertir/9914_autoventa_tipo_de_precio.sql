-- Reverte a migration 9914 (fork AutoVenta): tira a coluna que diz se o preço da
-- unidade é o total ou a entrega. Os montos não mudam (moram em
-- `catalog_products`), mas toda unidade volta a se ler como preço total.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9914_autoventa_tipo_de_precio.sql
-- ⚠️ Volte antes para uma versão do app anterior à 9914 (a de agora lê a coluna)
-- e tire o apêndice 9914 do baseline do fork, senão o próximo `update.sh` a recria.

alter table public.catalog_vehicle_details drop column if exists tipo_de_precio;

notify pgrst, 'reload schema';
