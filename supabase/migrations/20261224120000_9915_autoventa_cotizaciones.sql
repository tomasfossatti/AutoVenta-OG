-- manifest: Fork AutoVenta — cotização do prendário: `catalog_vehicle_details` guarda o código do modelo na financeira (`codia`) com os dados para os quais ele vale (`codia_para`), e nasce `autoventa_cotizaciones`, uma linha por cotação entregue ao cliente. Sem o registro, o controle antes do envio não tem contra o que comparar a cuota que a IA escreveu.
--
-- 9915 — o código do modelo na unidade e o registro das cotações.
--
-- 1. O CÓDIGO. A financeira cota por `codia` (o código InfoAuto), não pelo nome.
--    Procurar o nome a cada cotação depende de a agência ter escrito a versão
--    igual; por isso o código fica na unidade, posto por uma pessoa na tela ou
--    guardado na primeira cotação que achou um único modelo. `codia_para` diz de
--    onde ele veio e para que marca, modelo, versão, ano e condição vale: se a
--    unidade muda, o código guardado deixa de valer sozinho
--    (`lib/autoventa/cotizador/codia.ts`).
--
-- 2. O REGISTRO. `autoventa_cotizaciones` guarda os números que a financeira
--    devolveu, por negócio e unidade. É o que `lib/autoventa/cuotas-cotizadas.ts`
--    lê antes de cada envio, e o que o vendedor vê no negócio. Linha com
--    `cuotas` vazio = o cliente pediu mais que o máximo, que fica em
--    `maximo_cents`. O contato não se repete aqui: é o do negócio.
--
-- Só o servidor grava; a organização lê.
--
-- Reverter: `supabase/fork/revertir/9915_autoventa_cotizaciones.sql`.

alter table public.catalog_vehicle_details add column if not exists codia integer;
alter table public.catalog_vehicle_details add column if not exists codia_para text;

alter table public.catalog_vehicle_details drop constraint if exists catalog_vehicle_details_codia_check;
alter table public.catalog_vehicle_details
  add constraint catalog_vehicle_details_codia_check check (
    (codia is null and codia_para is null) or (codia > 0 and codia_para is not null)
  );

comment on column public.catalog_vehicle_details.codia is
  'Fork AutoVenta: código do modelo na financeira (InfoAuto). Só vale para o que diz `codia_para` (migration 9915).';

create table if not exists public.autoventa_cotizaciones (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  product_id uuid references public.catalog_products(id) on delete set null,
  -- O auto como foi dito ao cliente: a unidade pode ser editada ou apagada depois.
  unidad text not null,
  fuente text not null,
  codia integer not null,
  monto_cents bigint not null,
  maximo_cents bigint not null,
  currency text not null default 'ARS',
  -- [{"plazo": 60, "cuotas_cents": [165380800, 178793700]}]
  cuotas jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint autoventa_cotizaciones_fuente_check check (fuente in ('simulado', 'decreditos')),
  constraint autoventa_cotizaciones_currency_check check (currency = 'ARS'),
  constraint autoventa_cotizaciones_montos_check check (monto_cents > 0 and maximo_cents > 0),
  constraint autoventa_cotizaciones_cuotas_check check (jsonb_typeof(cuotas) = 'array')
);

create index if not exists autoventa_cotizaciones_lead_idx
  on public.autoventa_cotizaciones (organization_id, lead_id, created_at desc);
create index if not exists autoventa_cotizaciones_product_idx
  on public.autoventa_cotizaciones (product_id) where product_id is not null;

-- O negócio é da mesma organização da linha, mesmo com service role.
create or replace function public.fn_autoventa_financiacion_conferir()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not exists (
    select 1 from public.crm_leads l
     where l.id = new.lead_id and l.organization_id = new.organization_id
  ) then
    raise exception 'financiacion_de_outra_organizacao' using errcode = '23514';
  end if;
  return new;
end
$fn$;

revoke all on function public.fn_autoventa_financiacion_conferir() from public, anon, authenticated;

drop trigger if exists trg_autoventa_cotizacion_conferir on public.autoventa_cotizaciones;
create trigger trg_autoventa_cotizacion_conferir
  before insert or update on public.autoventa_cotizaciones
  for each row execute function public.fn_autoventa_financiacion_conferir();

alter table public.autoventa_cotizaciones enable row level security;

drop policy if exists autoventa_cotizaciones_select on public.autoventa_cotizaciones;
create policy autoventa_cotizaciones_select on public.autoventa_cotizaciones
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

revoke all on public.autoventa_cotizaciones from anon, authenticated;
grant select on public.autoventa_cotizaciones to authenticated;
grant all on public.autoventa_cotizaciones to service_role;

do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_cotizaciones is
  'Fork AutoVenta: as cuotas de prendário entregues ao cliente, uma linha por cotação (migration 9915). O controle antes do envio compara a mensagem da IA com estas linhas.';

notify pgrst, 'reload schema';
