-- manifest: **O arquivo do webhook aceita os canais sociais do Zernio (`zernio_social`).** O provedor do arquivo vem da SESSÃO, e as sessões de Instagram/Facebook pelo Zernio têm `provider = 'zernio_social'` — que faltava em `webhook_events_log_provider_check`. Todo aviso social morria com 23514 ("[arquivo-webhook] não consegui abrir a linha") e o corpo cru não ficava guardado. Alargamento puro de vocabulário: nenhuma linha que passava deixa de passar, nenhum backfill.
--
-- ── Medido ───────────────────────────────────────────────────────────────────
--
-- Produção do AutoVenta (20/12/2026): as mensagens de Instagram e Messenger
-- entravam e a IA respondia, mas `webhook_events_log` tinha zero linhas de
-- canal social e o log do app repetia o 23514 a cada aviso. Sem o corpo cru não
-- havia como ler o que o provedor manda (foi o que travou a investigação do
-- `sentVia` das automações de comentário).
--
-- ── Bloco único ──────────────────────────────────────────────────────────────
--
-- No `supabase/baseline.sql` o bloco desta constraint é editado NO LUGAR (regra
-- do #159), e esta lista é a COMPLETA daquele bloco: a 9418 (Efi) e a 9342
-- (Telegram) rodaram antes, e uma lista sem elas apagaria o vocabulário deles.
-- Idempotente: `drop constraint if exists` + `add`.
--
-- Reversão: supabase/fork/revertir/9907_autoventa_arquivo_webhook_zernio_social.sql

alter table public.webhook_events_log
  drop constraint if exists webhook_events_log_provider_check;
alter table public.webhook_events_log
  add constraint webhook_events_log_provider_check check (provider in (
    'waha', 'nuvemshop', 'generic', 'meta_cloud', 'zernio', 'zernio_social', 'datafy',
    'stripe', 'asaas', 'efi',
    'telegram'
  ));
