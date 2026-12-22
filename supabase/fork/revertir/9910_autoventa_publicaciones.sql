-- Reverte a migration 9910 (fork AutoVenta): apaga o calendário de conteúdo
-- (`autoventa_publicaciones` e `autoventa_contenido_semanas`) e o gatilho das
-- regras. As publicações se perdem: exporte antes se precisar delas.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9910_autoventa_publicaciones.sql
-- ⚠️ Tire também o apêndice 9910 do baseline do fork, senão o próximo
-- `update.sh` recria as tabelas.

drop table if exists public.autoventa_publicaciones;
drop table if exists public.autoventa_contenido_semanas;
drop function if exists public.fn_autoventa_publicacion_reglas();

notify pgrst, 'reload schema';
