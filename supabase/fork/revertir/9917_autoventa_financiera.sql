-- Reverte a migration 9917 (fork AutoVenta): tira a conexão das agências com a
-- financeira. ⚠️ Apaga as credenciais guardadas; cada agência carrega de novo.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9917_autoventa_financiera.sql
-- ⚠️ Volte antes para uma versão do app anterior à 9917 e tire o apêndice 9917
-- do baseline do fork, senão o próximo `update.sh` a recria.

drop table if exists public.autoventa_financieras;

notify pgrst, 'reload schema';
