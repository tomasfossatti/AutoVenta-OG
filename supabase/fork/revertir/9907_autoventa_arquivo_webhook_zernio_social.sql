-- Reverte a migration 9907 (fork AutoVenta): o arquivo do webhook volta a não
-- aceitar `zernio_social`. As linhas já gravadas com esse provedor são apagadas
-- antes, senão o CHECK antigo não volta (são só cópia do corpo cru; a mensagem
-- em si mora em `messages`).
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9907_autoventa_arquivo_webhook_zernio_social.sql
-- ⚠️ Tire também 'zernio_social' do bloco da constraint no baseline do fork,
-- senão o próximo `update.sh` o devolve.

delete from public.webhook_events_log where provider = 'zernio_social';

alter table public.webhook_events_log
  drop constraint if exists webhook_events_log_provider_check;
alter table public.webhook_events_log
  add constraint webhook_events_log_provider_check check (provider in (
    'waha', 'nuvemshop', 'generic', 'meta_cloud', 'zernio', 'datafy',
    'stripe', 'asaas', 'efi',
    'telegram'
  ));
