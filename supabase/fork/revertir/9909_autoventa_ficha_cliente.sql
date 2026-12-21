-- Reverte a migration 9909 (fork AutoVenta): apaga a ficha da agência
-- (`autoventa_fichas`) e a função que carimba `updated_at`. Os dados das
-- fichas se perdem: exporte antes se precisar deles.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9909_autoventa_ficha_cliente.sql
-- ⚠️ Tire também o apêndice 9909 do baseline do fork, senão o próximo
-- `update.sh` recria a tabela.

drop table if exists public.autoventa_fichas;
drop function if exists public.fn_autoventa_ficha_tocar();

notify pgrst, 'reload schema';
