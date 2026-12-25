-- manifest: Fork AutoVenta — piezas automáticas e publicação no Instagram (F4): `autoventa_publicacion` (a chave por agência, desligada de fábrica, só administrador grava), `autoventa_piezas_de_unidad` (qual unidade do estoque já gerou a sua peça), o bucket privado `autoventa-piezas` e as colunas de envio em `autoventa_publicaciones`.
--
-- 9919 — as peças e a publicação (F4 do plano de 30 dias).
--
-- NADA SAI SEM DUAS PESSOAS DIZEREM SIM.
--
--   `autoventa_publicacion.publicar` nasce `false` e só um administrador a
--   liga. Mesmo ligada, só sai o que está "aprobada", e a aprovação continua
--   sendo do gatilho da 9913.
--
-- A UNIDADE GERA A PEÇA UMA VEZ.
--
--   `autoventa_piezas_de_unidad` tem uma linha por unidade. A unidade que já
--   estava disponível quando esta migration chega entra como `previa` e não
--   gera nada: senão a primeira passada criaria rascunhos do estoque inteiro.
--
-- A PUBLICAÇÃO DE UMA UNIDADE NÃO PERTENCE A UMA SEMANA GERADA.
--
--   Ela pode cair numa semana que a IA ainda não escreveu, e uma linha em
--   `autoventa_contenido_semanas` faria o cron de domingo achar que a semana já
--   foi feita. Por isso sai a FK da semana e entra `origen`.
--
-- Reverter: `supabase/fork/revertir/9919_autoventa_piezas_y_publicacion.sql`.

alter table public.autoventa_publicaciones
  drop constraint if exists autoventa_publicaciones_semana_fk;
alter table public.autoventa_publicaciones
  add column if not exists origen text not null default 'semana',
  -- { variante, precio_cents, moneda, kilometros }: o que a imagem mostra.
  add column if not exists pieza jsonb,
  add column if not exists externo_id text,
  -- A aprovação a que os envios abaixo se referem: aprovar de novo recomeça a conta.
  add column if not exists envio_de timestamptz,
  add column if not exists envio_intentos integer not null default 0,
  add column if not exists envio_en timestamptz,
  add column if not exists envio_error text,
  add column if not exists envio_detalle text,
  add column if not exists publicada_en timestamptz,
  add column if not exists publicada_url text;
alter table public.autoventa_publicaciones
  drop constraint if exists autoventa_publicaciones_origen,
  drop constraint if exists autoventa_publicaciones_lunes,
  drop constraint if exists autoventa_publicaciones_pieza,
  drop constraint if exists autoventa_publicaciones_envio;
alter table public.autoventa_publicaciones
  add constraint autoventa_publicaciones_origen check (origen in ('semana', 'unidad')),
  add constraint autoventa_publicaciones_lunes check (extract(isodow from semana) = 1),
  add constraint autoventa_publicaciones_pieza check (pieza is null or jsonb_typeof(pieza) = 'object'),
  add constraint autoventa_publicaciones_envio check (
    envio_intentos >= 0
    and (envio_error is null or char_length(envio_error) <= 300)
    and (envio_detalle is null or char_length(envio_detalle) <= 500)
    and (publicada_url is null or publicada_url ~ '^https://')
  );

create index if not exists autoventa_publicaciones_en_curso_idx
  on public.autoventa_publicaciones (prevista_para) where estado in ('aprobada', 'programada');

create table if not exists public.autoventa_publicacion (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  publicar boolean not null default false,
  borradores boolean not null default true,
  channel_session_id uuid references public.channel_sessions(id) on delete set null,
  updated_by_user_id uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.autoventa_piezas_de_unidad (
  product_id uuid primary key references public.catalog_products(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  estado text not null default 'creando',
  intentos integer not null default 1,
  iniciada_en timestamptz not null default now(),
  constraint autoventa_piezas_de_unidad_estado check (estado in ('previa', 'creando', 'hecha', 'fallo')),
  constraint autoventa_piezas_de_unidad_intentos check (intentos >= 1)
);
create index if not exists autoventa_piezas_de_unidad_org_idx
  on public.autoventa_piezas_de_unidad (organization_id, iniciada_en desc);

-- Só na primeira vez: o baseline é reaplicado a cada atualização, e repetir
-- isto calaria a unidade que entrou um minuto antes.
insert into public.autoventa_piezas_de_unidad (product_id, organization_id, estado)
select d.product_id, d.organization_id, 'previa'
  from public.catalog_vehicle_details d
 where d.estado = 'disponible'
   and not exists (select 1 from public.autoventa_piezas_de_unidad)
on conflict (product_id) do nothing;

alter table public.autoventa_publicacion enable row level security;
alter table public.autoventa_piezas_de_unidad enable row level security;

drop policy if exists autoventa_publicacion_select on public.autoventa_publicacion;
create policy autoventa_publicacion_select on public.autoventa_publicacion
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

-- A conexão tem que ser da mesma agência: sem isto, um administrador publicaria
-- na conta de outra só sabendo o id.
drop policy if exists autoventa_publicacion_insert on public.autoventa_publicacion;
create policy autoventa_publicacion_insert on public.autoventa_publicacion
  for insert with check (
    ((select public.fn_is_platform_admin_full())
     or ((organization_id in (select public.fn_user_org_ids()))
         and public.fn_role_at_least(organization_id, 'admin')))
    and (channel_session_id is null or exists (
      select 1 from public.channel_sessions s
       where s.id = channel_session_id and s.organization_id = autoventa_publicacion.organization_id))
  );
drop policy if exists autoventa_publicacion_update on public.autoventa_publicacion;
create policy autoventa_publicacion_update on public.autoventa_publicacion
  for update using (
    (select public.fn_is_platform_admin_full())
    or ((organization_id in (select public.fn_user_org_ids()))
        and public.fn_role_at_least(organization_id, 'admin'))
  )
  with check (
    ((select public.fn_is_platform_admin_full())
     or ((organization_id in (select public.fn_user_org_ids()))
         and public.fn_role_at_least(organization_id, 'admin')))
    and (channel_session_id is null or exists (
      select 1 from public.channel_sessions s
       where s.id = channel_session_id and s.organization_id = autoventa_publicacion.organization_id))
  );

drop policy if exists autoventa_piezas_de_unidad_select on public.autoventa_piezas_de_unidad;
create policy autoventa_piezas_de_unidad_select on public.autoventa_piezas_de_unidad
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

revoke all on public.autoventa_publicacion from anon, authenticated;
revoke all on public.autoventa_piezas_de_unidad from anon, authenticated;
grant select, insert, update on public.autoventa_publicacion to authenticated;
grant select on public.autoventa_piezas_de_unidad to authenticated;
grant all on public.autoventa_publicacion to service_role;
grant all on public.autoventa_piezas_de_unidad to service_role;

-- Nenhuma policy em `storage.objects`: só o `service_role` lê e grava, e a tela
-- recebe um link assinado. Mesmo molde do `catalog-photos` (0390).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('autoventa-piezas', 'autoventa-piezas', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_publicacion is
  'Fork AutoVenta: se a agência publica no Instagram o que aprova, e em qual conta (migration 9919). Nasce desligada; só administrador grava.';
comment on table public.autoventa_piezas_de_unidad is
  'Fork AutoVenta: qual unidade do estoque já gerou o rascunho com a peça (migration 9919). Só o servidor grava.';

notify pgrst, 'reload schema';
