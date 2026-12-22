-- manifest: Fork AutoVenta — `autoventa_novedades_de_stock`: as mensagens de texto do grupo do estoque que diziam algo de uma unidade já carregada ("vendida", "reservada", "baja a U$S 28.000") e que o gerente aplicou à unidade ou ignorou. A mudança em si vai para `catalog_vehicle_details.estado` e `catalog_products.preco_cents`; aqui fica o que foi decidido sobre cada mensagem, para ela sair da lista.
--
-- 9912 — as novidades do grupo do estoque (etapa 4 do stock por fotos).
--
-- Depois de carregada, uma unidade muda pelo mesmo grupo onde chegou: "se
-- vendió la Hilux", respondido em cima da foto, ou "el Gol baja a 9 millones".
-- A tela propõe a mudança e o gerente confirma. Uma linha por MENSAGEM:
--
--   - `aplicada`: a unidade (`product_id`) recebeu `estado_nuevo` e/ou o preço
--     (`precio_cents` + `moneda`). `product_id` pode ficar nulo depois, se a
--     unidade for apagada (on delete set null): por isso o CHECK não o exige;
--   - `ignorada`: a mensagem sai da lista sem mudar nada, e não guarda unidade
--     nem valores.
--
-- `senado` fica de fora de propósito: a seña tem o seu próprio fluxo, com
-- comprovante (`lib/autoventa/sena.ts`), e uma frase no grupo não o substitui.
--
-- Leitura para a organização; escrita gerente para cima, pela rota
-- `app/api/v1/autoventa/stock-por-whatsapp/novedades`. Append-only para a sessão.
--
-- Reverter: `supabase/fork/revertir/9912_autoventa_novedades_de_stock.sql`.

create table if not exists public.autoventa_novedades_de_stock (
  message_id uuid primary key references public.messages(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  destino text not null,
  product_id uuid references public.catalog_products(id) on delete set null,
  estado_nuevo text,
  precio_cents bigint,
  moneda text,
  decided_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint autoventa_novedades_de_stock_destino_check check (destino in ('aplicada', 'ignorada')),
  constraint autoventa_novedades_de_stock_estado_check check (
    estado_nuevo is null or estado_nuevo in ('disponible', 'reservado', 'vendido')
  ),
  constraint autoventa_novedades_de_stock_moneda_check check (moneda is null or moneda in ('ARS', 'USD')),
  constraint autoventa_novedades_de_stock_precio_check check (
    (precio_cents is null and moneda is null) or (precio_cents > 0 and moneda is not null)
  ),
  constraint autoventa_novedades_de_stock_contenido_check check (
    (destino = 'aplicada' and (estado_nuevo is not null or precio_cents is not null))
    or (destino = 'ignorada' and product_id is null and estado_nuevo is null and precio_cents is null)
  )
);

create index if not exists idx_autoventa_novedades_de_stock_org
  on public.autoventa_novedades_de_stock (organization_id, created_at desc);
create index if not exists idx_autoventa_novedades_de_stock_product
  on public.autoventa_novedades_de_stock (product_id) where product_id is not null;

alter table public.autoventa_novedades_de_stock enable row level security;

drop policy if exists autoventa_novedades_de_stock_select on public.autoventa_novedades_de_stock;
create policy autoventa_novedades_de_stock_select on public.autoventa_novedades_de_stock
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

-- A mensagem e a unidade precisam ser da MESMA organização da linha: sem isto
-- um gerente tiraria da lista a mensagem de outra agência só sabendo o id.
drop policy if exists autoventa_novedades_de_stock_insert on public.autoventa_novedades_de_stock;
create policy autoventa_novedades_de_stock_insert on public.autoventa_novedades_de_stock
  for insert with check (
    (
      (select public.fn_is_platform_admin_full())
      or ((organization_id in (select public.fn_user_org_ids()))
          and public.fn_role_at_least(organization_id, 'manager'))
    )
    and exists (
      select 1 from public.messages m
      where m.id = message_id and m.organization_id = autoventa_novedades_de_stock.organization_id
    )
    and (
      product_id is null
      or exists (
        select 1 from public.catalog_products p
        where p.id = product_id and p.organization_id = autoventa_novedades_de_stock.organization_id
      )
    )
  );

-- Append-only para a sessão: sem UPDATE nem DELETE. A linha some com a
-- mensagem (cascade) ou com a organização.
revoke all on public.autoventa_novedades_de_stock from anon;
revoke update, delete, truncate on public.autoventa_novedades_de_stock from authenticated;
grant select, insert on public.autoventa_novedades_de_stock to authenticated;
grant all on public.autoventa_novedades_de_stock to service_role;

do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_novedades_de_stock is
  'Fork AutoVenta: mensagens de texto do grupo do estoque que o gerente aplicou a uma unidade (estado e/ou preço) ou ignorou. A mudança vive em catalog_vehicle_details e catalog_products; aqui só a decisão sobre a mensagem. Append-only para a sessão (migration 9912).';

notify pgrst, 'reload schema';
