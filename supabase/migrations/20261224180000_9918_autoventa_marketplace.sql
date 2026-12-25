-- manifest: Fork AutoVenta — `autoventa_marketplace`, o registro de cada unidade do estoque publicada no Facebook Marketplace (estado, perfil, link e o texto ajustado), e `catalog_vehicle_details.carroceria`, que o formulário do Facebook pede. Uma publicação viva por unidade: o índice único impede publicar o mesmo auto duas vezes.
--
-- 9918 — a fila do Marketplace (fase 1: publicação à mão).
--
-- O QUE MORA AQUI E O QUE SE CALCULA.
--
--   Dados, preço e fotos continuam no estoque e são lidos na hora. Esta tabela
--   guarda só o que a pessoa decidiu (texto ajustado, foto e luz da capa) e o que
--   aconteceu no Facebook. `descripcion` nula é o texto automático. A capa não se
--   guarda: é desenhada a cada pedido, com o preço de agora.
--
--   "Por dar de baja" NÃO é um estado gravado: é publicação viva de unidade que
--   deixou de estar `disponible`, calculada na leitura
--   (`lib/autoventa/marketplace/reglas.ts`).
--
-- UMA POR UNIDADE. Só uma linha que não esteja `dada_de_baja` por unidade: o
-- Facebook marca cópias como duplicadas. `unidad` guarda o nome para que dê para
-- tirar do ar uma unidade já apagada do estoque.
--
-- Não confundir com `autoventa_publicaciones` (9913), que é o calendário de conteúdo.
--
-- Só o servidor grava (vendedor para cima, pela rota); a organização lê.
--
-- Reverter: `supabase/fork/revertir/9918_autoventa_marketplace.sql`.

alter table public.catalog_vehicle_details add column if not exists carroceria text;
alter table public.catalog_vehicle_details
  drop constraint if exists catalog_vehicle_details_carroceria_check;
alter table public.catalog_vehicle_details
  add constraint catalog_vehicle_details_carroceria_check check (
    carroceria is null or carroceria in (
      'sedan', 'hatchback', 'suv', 'pickup', 'coupe', 'familiar', 'convertible', 'monovolumen', 'utilitario', 'otro'
    )
  );
comment on column public.catalog_vehicle_details.carroceria is
  'Fork AutoVenta: tipo de carroceria, pedido pelo formulário do Facebook Marketplace (migration 9918).';

create table if not exists public.autoventa_marketplace (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid,
  unidad text not null,
  estado text not null default 'pendiente',
  descripcion text,
  portada_foto text,
  portada_encuadre text not null default 'centro',
  portada_luz text not null default 'suave',
  perfil text,
  link text,
  motivo text,
  publicada_por uuid references auth.users(id) on delete set null,
  publicada_en timestamptz,
  baja_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint autoventa_marketplace_unidad_fk foreign key (organization_id, product_id)
    references public.catalog_products(organization_id, id) on delete set null (product_id),
  constraint autoventa_marketplace_estado_check check (
    estado in ('pendiente', 'en_revision', 'publicada', 'rechazada', 'dada_de_baja')
  ),
  constraint autoventa_marketplace_portada_check check (
    portada_encuadre in ('arriba', 'centro', 'abajo') and portada_luz in ('original', 'suave')
  ),
  constraint autoventa_marketplace_registro_check check (
    estado not in ('en_revision', 'publicada') or (perfil is not null and publicada_en is not null)
  ),
  constraint autoventa_marketplace_link_check check (
    link is null or (char_length(link) <= 500 and link ~ '^https://([a-z0-9-]+\.)*facebook\.com/')
  ),
  constraint autoventa_marketplace_textos_check check (
    char_length(unidad) between 1 and 300
    and (descripcion is null or char_length(descripcion) between 1 and 4000)
    and (portada_foto is null or char_length(portada_foto) <= 300)
    and (perfil is null or char_length(perfil) between 1 and 120)
    and (motivo is null or char_length(motivo) <= 500)
  )
);

create unique index if not exists autoventa_marketplace_una_viva
  on public.autoventa_marketplace (organization_id, product_id) where estado <> 'dada_de_baja';
create index if not exists autoventa_marketplace_org_idx
  on public.autoventa_marketplace (organization_id, estado, updated_at desc);

drop trigger if exists trg_autoventa_marketplace_updated_at on public.autoventa_marketplace;
create trigger trg_autoventa_marketplace_updated_at
  before update on public.autoventa_marketplace
  for each row execute function public.fn_set_updated_at();

alter table public.autoventa_marketplace enable row level security;

drop policy if exists autoventa_marketplace_select on public.autoventa_marketplace;
create policy autoventa_marketplace_select on public.autoventa_marketplace
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

revoke all on public.autoventa_marketplace from anon, authenticated;
grant select on public.autoventa_marketplace to authenticated;
grant all on public.autoventa_marketplace to service_role;

do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_marketplace is
  'Fork AutoVenta: o que foi publicado de cada unidade no Facebook Marketplace (migration 9918). Uma viva por unidade; só o servidor grava.';

notify pgrst, 'reload schema';
