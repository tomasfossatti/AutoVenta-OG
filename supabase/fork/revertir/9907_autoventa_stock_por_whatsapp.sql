-- Reverte a migration 9907 (fork AutoVenta): apaga a escolha do grupo do
-- estoque e o registro das fotos já aproveitadas. As mensagens e as fotos do
-- grupo não são tocadas (moram em messages e no bucket whatsapp-media), nem as
-- unidades já criadas.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9907_autoventa_stock_por_whatsapp.sql
-- ⚠️ Tire também o apêndice 9907 do baseline do fork, senão o próximo
-- `update.sh` recria as tabelas vazias (e os lotes já usados voltam à tela).

drop table if exists public.autoventa_fotos_de_stock_usadas;
drop table if exists public.autoventa_grupo_de_stock;

notify pgrst, 'reload schema';
