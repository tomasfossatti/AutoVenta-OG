-- manifest: Fork AutoVenta — `autoventa_fichas`, a ficha da agência (marca, negócio, canais, conteúdo e pauta) em tabela 1:1 com `organizations`: o lugar único de onde as fases do plano de 30 dias (conteúdo, catálogo web, alta e pauta) leem os dados da agência. Leitura para a organização, escrita de gerente para cima; sem linha = ficha vazia.
--
-- 9909 — a ficha da agência (F1 do plano de 30 dias).
--
-- POR QUE JSONB POR SEÇÃO.
--
--   São cinco seções com campos que ainda vão mudar enquanto as fases F3–F8
--   nascem (pilares, formatos, umbrais de pauta). Colunas tipadas obrigariam
--   uma migration a cada campo novo. A forma de cada campo é validada por Zod
--   em `lib/autoventa/ficha.ts`, a ÚNICA porta de leitura e escrita; o banco
--   garante só que cada seção é um objeto — o mesmo contrato de `settings`.
--
-- O QUE NÃO MORA AQUI.
--
--   Logo e cor principal são os de `organizations.settings.branding` (tela
--   Marca, `fn_definir_marca_da_organizacao`): a ficha os lê e não os copia,
--   para o sistema, o catálogo e as peças não divergirem. Preço e estoque são
--   de `catalog_products`/`catalog_vehicle_details`.
--
-- SEM GATILHO NEM BACKFILL.
--
--   Organização sem linha tem ficha vazia (`leerFicha` devolve a ficha vazia).
--   A primeira gravação faz upsert. Assim nada muda na criação de organização,
--   que outros invariantes do original conferem chave por chave.
--
-- Reverter: `supabase/fork/revertir/9909_autoventa_ficha_cliente.sql`.

create table if not exists public.autoventa_fichas (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  marca jsonb not null default '{}'::jsonb,
  negocio jsonb not null default '{}'::jsonb,
  canales jsonb not null default '{}'::jsonb,
  contenido jsonb not null default '{}'::jsonb,
  pauta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint autoventa_fichas_marca_objeto check (jsonb_typeof(marca) = 'object'),
  constraint autoventa_fichas_negocio_objeto check (jsonb_typeof(negocio) = 'object'),
  constraint autoventa_fichas_canales_objeto check (jsonb_typeof(canales) = 'object'),
  constraint autoventa_fichas_contenido_objeto check (jsonb_typeof(contenido) = 'object'),
  constraint autoventa_fichas_pauta_objeto check (jsonb_typeof(pauta) = 'object')
);

create or replace function public.fn_autoventa_ficha_tocar()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  new.updated_at := now();
  return new;
end
$fn$;

revoke all on function public.fn_autoventa_ficha_tocar() from public, anon, authenticated;

drop trigger if exists trg_autoventa_ficha_tocar on public.autoventa_fichas;
create trigger trg_autoventa_ficha_tocar
  before update on public.autoventa_fichas
  for each row execute function public.fn_autoventa_ficha_tocar();

alter table public.autoventa_fichas enable row level security;

drop policy if exists autoventa_fichas_select on public.autoventa_fichas;
create policy autoventa_fichas_select on public.autoventa_fichas
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

drop policy if exists autoventa_fichas_insert on public.autoventa_fichas;
create policy autoventa_fichas_insert on public.autoventa_fichas
  for insert with check (
    (select public.fn_is_platform_admin_full())
    or ((organization_id in (select public.fn_user_org_ids()))
        and public.fn_role_at_least(organization_id, 'manager'))
  );

drop policy if exists autoventa_fichas_write on public.autoventa_fichas;
create policy autoventa_fichas_write on public.autoventa_fichas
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

-- Sem política de DELETE: a ficha se esvazia campo a campo, não se apaga.

revoke all on public.autoventa_fichas from anon;
-- Toda tabela nova nasce com DELETE direto para `authenticated`; aqui não há o
-- que apagar, então o grant sai junto com a política que não existe.
revoke delete on public.autoventa_fichas from authenticated;
grant select, insert, update on public.autoventa_fichas to authenticated;
grant all on public.autoventa_fichas to service_role;

-- As três travas do modo somente leitura do suporte, depois da tabela (mesmo
-- molde dos outros apêndices do baseline).
do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_fichas is
  'Fork AutoVenta: a ficha da agência, 1:1 com organizations (migration 9909). Ler e gravar só por lib/autoventa/ficha.ts. Logo e cor principal ficam em organizations.settings.branding.';

notify pgrst, 'reload schema';
