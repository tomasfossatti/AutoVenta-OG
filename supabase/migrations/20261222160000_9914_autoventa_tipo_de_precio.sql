-- manifest: Fork AutoVenta — `catalog_vehicle_details.tipo_de_precio`: se o preço da unidade é o total ou só a entrega (o que se paga ao levar o auto). Sem isto, a agência que publica a entrega via o monto sair como preço total na web e na resposta do agente. Toda unidade existente fica em `total`, que é o que o sistema já dizia.
--
-- 9914 — o que significa o preço da unidade.
--
-- Muitas agências publicam a ENTREGA, não o preço total: o saldo se financia. O
-- número mora em `catalog_products.preco_cents`, que é do original e segue
-- igual; aqui fica só como ele se lê. A página do catálogo escreve "Entrega", o
-- agente recebe o aviso junto com a ficha e o conteúdo semanal também.
--
-- O padrão é `total`: nenhuma unidade muda de sentido sozinha. Quem publica
-- entregas marca cada auto na tela do catálogo.
--
-- Reverter: `supabase/fork/revertir/9914_autoventa_tipo_de_precio.sql`.

alter table public.catalog_vehicle_details
  add column if not exists tipo_de_precio text not null default 'total';

alter table public.catalog_vehicle_details
  drop constraint if exists catalog_vehicle_details_tipo_de_precio_check;
alter table public.catalog_vehicle_details
  add constraint catalog_vehicle_details_tipo_de_precio_check check (tipo_de_precio in ('total', 'entrega'));

comment on column public.catalog_vehicle_details.tipo_de_precio is
  'Fork AutoVenta: se preco_cents da unidade é o preço total ou só a entrega (migration 9914).';

notify pgrst, 'reload schema';
