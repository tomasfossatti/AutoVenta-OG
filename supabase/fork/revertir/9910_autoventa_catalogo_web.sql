-- Reverte a migration 9910 (fork AutoVenta): apaga a chave do catálogo web.
-- As páginas públicas /catalogo/<slug> passam a responder 404 para todas as
-- agências. O estoque não é tocado: ele mora em catalog_products e
-- catalog_vehicle_details.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9910_autoventa_catalogo_web.sql
-- ⚠️ Tire também o apêndice 9910 do baseline do fork, senão o próximo
-- `update.sh` recria a tabela (vazia, com todas as agências desligadas).

drop table if exists public.autoventa_catalogo_web;

notify pgrst, 'reload schema';
