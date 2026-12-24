-- Reverte a migration 9918 (fork AutoVenta): apaga a chave de publicação, o
-- registro de unidades e as colunas de envio. As publicações ficam; as que
-- nasceram de uma unidade passam a ser publicações comuns.
--
-- ⚠️ Antes de aplicar, cancele o que estiver "programada": depois disto o CRM
-- não sabe mais qual é o envio, e ele sai mesmo assim.
-- ⚠️ O bucket `autoventa-piezas` fica: apague-o pelo Storage, com os arquivos.
-- ⚠️ Tire também o apêndice 9918 do baseline do fork, senão o próximo
-- `update.sh` recria tudo.
--
-- A FK da semana não volta: pode haver publicações em semanas sem linha.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9918_autoventa_piezas_y_publicacion.sql

drop table if exists public.autoventa_piezas_de_unidad;
drop table if exists public.autoventa_publicacion;
drop index if exists public.autoventa_publicaciones_en_curso_idx;
alter table if exists public.autoventa_publicaciones
  drop constraint if exists autoventa_publicaciones_origen,
  drop constraint if exists autoventa_publicaciones_lunes,
  drop constraint if exists autoventa_publicaciones_pieza,
  drop constraint if exists autoventa_publicaciones_envio,
  drop column if exists origen,
  drop column if exists pieza,
  drop column if exists externo_id,
  drop column if exists envio_de,
  drop column if exists envio_intentos,
  drop column if exists envio_en,
  drop column if exists envio_error,
  drop column if exists envio_detalle,
  drop column if exists publicada_en,
  drop column if exists publicada_url;

notify pgrst, 'reload schema';
