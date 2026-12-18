-- manifest: Fork AutoVenta — `autoventa_catalogo_web`, a chave do catálogo web público da agência (ligado, número de WhatsApp do botão e se mostra preço), 1:1 com a organização. O estoque mostrado sai do catálogo que já existe (`catalog_products` + `catalog_vehicle_details`): nada é copiado.
--
-- 9906 — o catálogo web (etapa 1 do stock por fotos).
--
-- A página pública `/catalogo/<slug da organização>` lista as unidades com
-- ficha em estado `disponible`, as mesmas que o agente oferece. Esta tabela só
-- guarda a decisão da agência de publicar:
--
--   - `habilitado` nasce falso: o estoque de ninguém vira página pública sem
--     que um gerente ligue a chave na tela do catálogo;
--   - `whatsapp` é o número do botão "Consultar por WhatsApp", só dígitos com
--     código de país (o formato do link wa.me); sem número, a página não mostra
--     o botão;
--   - `mostrar_precio` deixa a agência publicar sem preço ("Consultar precio").
--
-- Leitura para a organização; escrita gerente para cima, pela rota da tela
-- (`app/api/v1/autoventa/catalogo-web`). A página pública lê por service role,
-- resolvendo a organização pelo slug do caminho e exigindo `habilitado`.
--
-- Reverter: `supabase/fork/revertir/9906_autoventa_catalogo_web.sql`.

create table if not exists public.autoventa_catalogo_web (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  habilitado boolean not null default false,
  whatsapp text,
  mostrar_precio boolean not null default true,
  updated_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint autoventa_catalogo_web_whatsapp_check check (whatsapp is null or whatsapp ~ '^[0-9]{8,15}$')
);

drop trigger if exists trg_autoventa_catalogo_web_updated_at on public.autoventa_catalogo_web;
create trigger trg_autoventa_catalogo_web_updated_at
  before update on public.autoventa_catalogo_web
  for each row execute function public.fn_set_updated_at();

alter table public.autoventa_catalogo_web enable row level security;

drop policy if exists autoventa_catalogo_web_select on public.autoventa_catalogo_web;
create policy autoventa_catalogo_web_select on public.autoventa_catalogo_web
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

drop policy if exists autoventa_catalogo_web_insert on public.autoventa_catalogo_web;
create policy autoventa_catalogo_web_insert on public.autoventa_catalogo_web
  for insert with check (
    (select public.fn_is_platform_admin_full())
    or ((organization_id in (select public.fn_user_org_ids()))
        and public.fn_role_at_least(organization_id, 'manager'))
  );

drop policy if exists autoventa_catalogo_web_write on public.autoventa_catalogo_web;
create policy autoventa_catalogo_web_write on public.autoventa_catalogo_web
  for update using (
    (select public.fn_is_platform_admin_full())
    or ((organization_id in (select public.fn_user_org_ids()))
        and public.fn_role_at_least(organization_id, 'manager'))
  )
  with check (
    (select public.fn_is_platform_admin_full())
    or ((organization_id in (select public.fn_user_org_ids()))
        and public.fn_role_at_least(organization_id, 'manager'))
  );

-- Sem DELETE para ninguém da sessão: desligar é `habilitado = false`, e a
-- linha some sozinha com a organização (cascade).
revoke all on public.autoventa_catalogo_web from anon;
revoke delete, truncate on public.autoventa_catalogo_web from authenticated;
grant select, insert, update on public.autoventa_catalogo_web to authenticated;
grant all on public.autoventa_catalogo_web to service_role;

-- As travas do modo somente leitura do suporte, depois da tabela (mesmo molde
-- dos outros apêndices do baseline).
do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_catalogo_web is
  'Fork AutoVenta: o catálogo web público da agência (/catalogo/<slug>). Nasce desligado; o estoque mostrado sai de catalog_products + catalog_vehicle_details (só `disponible`), nada é copiado aqui (migration 9906).';

notify pgrst, 'reload schema';
