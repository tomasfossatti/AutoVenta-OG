-- Reverte a migration 9916 (fork AutoVenta): tira as solicitações de
-- pré-qualificação. ⚠️ Apaga os consentimentos e resultados guardados.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9916_autoventa_precalificaciones.sql
-- ⚠️ Volte antes para uma versão do app anterior à 9916 e tire o apêndice 9916
-- do baseline do fork, senão o próximo `update.sh` a recria.

drop table if exists public.autoventa_precalificaciones;

notify pgrst, 'reload schema';
