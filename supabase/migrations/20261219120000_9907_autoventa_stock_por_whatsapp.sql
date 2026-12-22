-- manifest: Fork AutoVenta — o grupo de WhatsApp onde chega o estoque (`autoventa_grupo_de_stock`, 1:1 com a organização, aponta para um grupo já ligado em `channel_session_groups`) e o registro das fotos desse grupo que já viraram unidade ou foram descartadas (`autoventa_fotos_de_stock_usadas`). As fotos em si não são copiadas: moram em `messages` e no bucket `whatsapp-media`, onde a entrada de grupo já as guarda.
--
-- 9907 — o grupo do estoque (etapa 3 do stock por fotos).
--
-- A agência manda as fotos dos autos num grupo de WhatsApp. Ligado o grupo em
-- Conexões › Grupos, as mensagens já entram em `messages` (conversa de grupo)
-- e as fotos já vão para o Storage. Falta dizer QUAL grupo é o do estoque e
-- lembrar o que já foi aproveitado:
--
--   - `autoventa_grupo_de_stock.channel_session_group_id` é o grupo escolhido
--     pelo gerente na tela do catálogo; nulo = nenhum. A política de escrita
--     confere que o grupo é da própria organização;
--   - `autoventa_fotos_de_stock_usadas` tem uma linha por FOTO (mensagem) de um
--     lote que a pessoa carregou (`cargada`, com a unidade criada) ou descartou
--     (`descartada`). A tela esconde o lote que tem alguma foto aqui. É
--     append-only para a sessão: decidir de novo não está no escopo.
--
-- Leitura para a organização; escrita gerente para cima, pelas rotas de
-- `app/api/v1/autoventa/stock-por-whatsapp`.
--
-- Reverter: `supabase/fork/revertir/9907_autoventa_stock_por_whatsapp.sql`.

create table if not exists public.autoventa_grupo_de_stock (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  channel_session_group_id uuid references public.channel_session_groups(id) on delete set null,
  updated_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_autoventa_grupo_de_stock_updated_at on public.autoventa_grupo_de_stock;
create trigger trg_autoventa_grupo_de_stock_updated_at
  before update on public.autoventa_grupo_de_stock
  for each row execute function public.fn_set_updated_at();

alter table public.autoventa_grupo_de_stock enable row level security;

drop policy if exists autoventa_grupo_de_stock_select on public.autoventa_grupo_de_stock;
create policy autoventa_grupo_de_stock_select on public.autoventa_grupo_de_stock
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

drop policy if exists autoventa_grupo_de_stock_insert on public.autoventa_grupo_de_stock;
create policy autoventa_grupo_de_stock_insert on public.autoventa_grupo_de_stock
  for insert with check (
    (
      (select public.fn_is_platform_admin_full())
      or ((organization_id in (select public.fn_user_org_ids()))
          and public.fn_role_at_least(organization_id, 'manager'))
    )
    and (
      channel_session_group_id is null
      or exists (
        select 1 from public.channel_session_groups g
        where g.id = channel_session_group_id and g.organization_id = autoventa_grupo_de_stock.organization_id
      )
    )
  );

drop policy if exists autoventa_grupo_de_stock_write on public.autoventa_grupo_de_stock;
create policy autoventa_grupo_de_stock_write on public.autoventa_grupo_de_stock
  for update using (
    (select public.fn_is_platform_admin_full())
    or ((organization_id in (select public.fn_user_org_ids()))
        and public.fn_role_at_least(organization_id, 'manager'))
  )
  with check (
    (
      (select public.fn_is_platform_admin_full())
      or ((organization_id in (select public.fn_user_org_ids()))
          and public.fn_role_at_least(organization_id, 'manager'))
    )
    and (
      channel_session_group_id is null
      or exists (
        select 1 from public.channel_session_groups g
        where g.id = channel_session_group_id and g.organization_id = autoventa_grupo_de_stock.organization_id
      )
    )
  );

-- Sem DELETE para a sessão: "nenhum grupo" é `channel_session_group_id = null`.
revoke all on public.autoventa_grupo_de_stock from anon;
revoke delete, truncate on public.autoventa_grupo_de_stock from authenticated;
grant select, insert, update on public.autoventa_grupo_de_stock to authenticated;
grant all on public.autoventa_grupo_de_stock to service_role;

create table if not exists public.autoventa_fotos_de_stock_usadas (
  message_id uuid primary key references public.messages(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  destino text not null,
  product_id uuid references public.catalog_products(id) on delete set null,
  decided_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint autoventa_fotos_de_stock_usadas_destino_check check (destino in ('cargada', 'descartada')),
  constraint autoventa_fotos_de_stock_usadas_producto_check check (destino = 'cargada' or product_id is null)
);

create index if not exists idx_autoventa_fotos_de_stock_usadas_org
  on public.autoventa_fotos_de_stock_usadas (organization_id, created_at desc);

alter table public.autoventa_fotos_de_stock_usadas enable row level security;

drop policy if exists autoventa_fotos_de_stock_usadas_select on public.autoventa_fotos_de_stock_usadas;
create policy autoventa_fotos_de_stock_usadas_select on public.autoventa_fotos_de_stock_usadas
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

-- A foto e a unidade precisam ser da MESMA organização da linha: sem isto um
-- gerente marcaria como usada a mensagem de outra agência (e a esconderia da
-- tela dela) só sabendo o id.
drop policy if exists autoventa_fotos_de_stock_usadas_insert on public.autoventa_fotos_de_stock_usadas;
create policy autoventa_fotos_de_stock_usadas_insert on public.autoventa_fotos_de_stock_usadas
  for insert with check (
    (
      (select public.fn_is_platform_admin_full())
      or ((organization_id in (select public.fn_user_org_ids()))
          and public.fn_role_at_least(organization_id, 'manager'))
    )
    and exists (
      select 1 from public.messages m
      where m.id = message_id and m.organization_id = autoventa_fotos_de_stock_usadas.organization_id
    )
    and (
      product_id is null
      or exists (
        select 1 from public.catalog_products p
        where p.id = product_id and p.organization_id = autoventa_fotos_de_stock_usadas.organization_id
      )
    )
  );

-- Append-only para a sessão: sem UPDATE nem DELETE. A linha some com a
-- mensagem (cascade) ou com a organização.
revoke all on public.autoventa_fotos_de_stock_usadas from anon;
revoke update, delete, truncate on public.autoventa_fotos_de_stock_usadas from authenticated;
grant select, insert on public.autoventa_fotos_de_stock_usadas to authenticated;
grant all on public.autoventa_fotos_de_stock_usadas to service_role;

do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_grupo_de_stock is
  'Fork AutoVenta: o grupo de WhatsApp (já ligado em channel_session_groups) onde a agência manda as fotos do estoque. Nulo = nenhum (migration 9907).';
comment on table public.autoventa_fotos_de_stock_usadas is
  'Fork AutoVenta: fotos do grupo do estoque que já viraram unidade (cargada) ou foram descartadas. A tela esconde o lote com alguma foto aqui. Append-only para a sessão (migration 9907).';

notify pgrst, 'reload schema';
