-- Reverte a migration 9912 (fork AutoVenta): apaga o registro das novidades do
-- grupo do estoque que foram aplicadas ou ignoradas. As mudanças já aplicadas às
-- unidades (estado e preço) ficam: elas moram em catalog_vehicle_details e
-- catalog_products, e esta reversão não as desfaz.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9912_autoventa_novedades_de_stock.sql
-- ⚠️ Tire também o apêndice 9912 do baseline do fork, senão o próximo
-- update.sh recria a tabela.

drop table if exists public.autoventa_novedades_de_stock;
notify pgrst, 'reload schema';
