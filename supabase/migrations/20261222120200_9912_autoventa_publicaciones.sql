-- manifest: Fork AutoVenta — `autoventa_publicaciones` e `autoventa_contenido_semanas`: o calendário semanal de conteúdo da agência. Leitura para a organização, edição de gerente para cima, aprovação só de administrador (gatilho). Quem cria as publicações é o servidor; uma linha por organização e semana impede gerar a mesma semana duas vezes.
--
-- 9912 — o calendário de conteúdo (F3 do plano de 30 dias).
--
-- QUEM ESCREVE O QUÊ.
--
--   As publicações nascem no servidor (cron de domingo ou botão "Gerar
--   semana"), por conexão de serviço: `authenticated` não tem INSERT nem
--   DELETE. Ele só atualiza as colunas do texto, a data e o estado,
--   e a RLS exige gerente. Descartar é um estado, não um DELETE.
--
-- A APROVAÇÃO É DO BANCO.
--
--   A F4 vai publicar o que estiver aprovado, então "aprobada" não pode
--   depender da tela. O gatilho exige administrador com sessão, carimba quem e
--   quando, e devolve a rascunho o que for editado depois de aprovado: o que
--   sai é sempre o texto que uma pessoa aprovou. "programada" e "publicada"
--   são do sistema (F4), e só a partir de algo aprovado.
--
-- Reverter: `supabase/fork/revertir/9912_autoventa_publicaciones.sql`.

create table if not exists public.autoventa_contenido_semanas (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  semana date not null,
  estado text not null default 'generando',
  -- Conta as gerações e serve de senha: só grava quem ainda é a tentativa atual.
  intentos integer not null default 1,
  origen text not null default 'manual',
  error text,
  iniciada_en timestamptz not null default now(),
  terminada_en timestamptz,
  primary key (organization_id, semana),
  constraint autoventa_contenido_semanas_lunes check (extract(isodow from semana) = 1),
  constraint autoventa_contenido_semanas_estado check (estado in ('generando', 'lista', 'fallo')),
  constraint autoventa_contenido_semanas_origen check (origen in ('manual', 'cron')),
  constraint autoventa_contenido_semanas_intentos check (intentos >= 1),
  constraint autoventa_contenido_semanas_error check (error is null or char_length(error) <= 300)
);

create table if not exists public.autoventa_publicaciones (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  semana date not null,
  prevista_para timestamptz not null,
  formato text not null,
  pilar text not null,
  gancho text not null,
  guion text not null,
  copy text not null,
  -- { plano, lugar, que_mostrar }
  grabacion jsonb not null default '{}'::jsonb,
  product_id uuid,
  estado text not null default 'borrador',
  archivos text[] not null default '{}'::text[],
  -- [{ texto, por, en }]: os pedidos de outra versão, em ordem.
  comentarios jsonb not null default '[]'::jsonb,
  aprobada_por uuid references auth.users(id) on delete set null,
  aprobada_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint autoventa_publicaciones_semana_fk foreign key (organization_id, semana)
    references public.autoventa_contenido_semanas(organization_id, semana) on delete cascade,
  -- A unidade é sempre da mesma agência; apagada do estoque, a publicação fica sem unidade.
  constraint autoventa_publicaciones_unidad_fk foreign key (organization_id, product_id)
    references public.catalog_products(organization_id, id) on delete set null (product_id),
  constraint autoventa_publicaciones_formato check (formato in ('reel', 'post', 'carrusel', 'historia')),
  constraint autoventa_publicaciones_estado check (estado in ('borrador', 'aprobada', 'programada', 'publicada', 'descartada')),
  constraint autoventa_publicaciones_grabacion check (jsonb_typeof(grabacion) = 'object'),
  constraint autoventa_publicaciones_comentarios check (jsonb_typeof(comentarios) = 'array'),
  constraint autoventa_publicaciones_textos check (
    char_length(pilar) <= 80 and char_length(gancho) between 1 and 300
    and char_length(guion) between 1 and 5000 and char_length(copy) between 1 and 2200
  )
);

create index if not exists autoventa_publicaciones_org_semana_idx
  on public.autoventa_publicaciones (organization_id, semana, prevista_para);
create index if not exists autoventa_publicaciones_unidad_idx
  on public.autoventa_publicaciones (organization_id, product_id) where product_id is not null;

create or replace function public.fn_autoventa_publicacion_reglas()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_usuario uuid := auth.uid();
  v_cambio_texto boolean;
begin
  new.updated_at := clock_timestamp();

  if tg_op = 'INSERT' then
    if new.estado <> 'borrador' then
      raise exception 'autoventa_publicacion_nace_borrador' using errcode = '42501';
    end if;
    new.aprobada_por := null;
    new.aprobada_en := null;
    return new;
  end if;

  v_cambio_texto := (new.prevista_para, new.formato, new.pilar, new.gancho, new.guion, new.copy, new.grabacion, new.archivos)
    is distinct from (old.prevista_para, old.formato, old.pilar, old.gancho, old.guion, old.copy, old.grabacion, old.archivos);

  if v_cambio_texto and old.estado in ('programada', 'publicada') then
    raise exception 'autoventa_publicacion_ya_programada' using errcode = '42501';
  end if;

  if new.estado = 'aprobada' and old.estado <> 'aprobada' then
    if v_usuario is null
       or not (public.fn_role_at_least(new.organization_id, 'admin') or public.fn_is_platform_admin_full()) then
      raise exception 'autoventa_publicacion_aprueba_admin' using errcode = '42501';
    end if;
    if old.estado <> 'borrador' then
      raise exception 'autoventa_publicacion_estado_invalido' using errcode = '42501';
    end if;
    new.aprobada_por := v_usuario;
    new.aprobada_en := now();
  elsif new.estado = 'aprobada' then
    if v_cambio_texto or new.product_id is distinct from old.product_id then
      new.estado := 'borrador';
      new.aprobada_por := null;
      new.aprobada_en := null;
    end if;
  elsif new.estado in ('programada', 'publicada') then
    if new.estado <> old.estado
       and (v_usuario is not null or v_cambio_texto
            or not ((old.estado = 'aprobada') or (old.estado = 'programada' and new.estado = 'publicada'))) then
      raise exception 'autoventa_publicacion_estado_invalido' using errcode = '42501';
    end if;
  else
    -- borrador ou descartada: o que já está com o sistema não volta pela tela.
    if old.estado in ('programada', 'publicada') and v_usuario is not null then
      raise exception 'autoventa_publicacion_ya_programada' using errcode = '42501';
    end if;
    new.aprobada_por := null;
    new.aprobada_en := null;
  end if;
  return new;
end
$fn$;

revoke all on function public.fn_autoventa_publicacion_reglas() from public, anon, authenticated;

drop trigger if exists trg_autoventa_publicacion_reglas on public.autoventa_publicaciones;
create trigger trg_autoventa_publicacion_reglas
  before insert or update on public.autoventa_publicaciones
  for each row execute function public.fn_autoventa_publicacion_reglas();

alter table public.autoventa_contenido_semanas enable row level security;
alter table public.autoventa_publicaciones enable row level security;

drop policy if exists autoventa_contenido_semanas_select on public.autoventa_contenido_semanas;
create policy autoventa_contenido_semanas_select on public.autoventa_contenido_semanas
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

drop policy if exists autoventa_publicaciones_select on public.autoventa_publicaciones;
create policy autoventa_publicaciones_select on public.autoventa_publicaciones
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

drop policy if exists autoventa_publicaciones_write on public.autoventa_publicaciones;
create policy autoventa_publicaciones_write on public.autoventa_publicaciones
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

revoke all on public.autoventa_contenido_semanas from anon, authenticated;
revoke all on public.autoventa_publicaciones from anon, authenticated;
grant select on public.autoventa_contenido_semanas to authenticated;
grant select on public.autoventa_publicaciones to authenticated;
grant update (prevista_para, gancho, guion, copy, grabacion, estado)
  on public.autoventa_publicaciones to authenticated;
grant all on public.autoventa_contenido_semanas to service_role;
grant all on public.autoventa_publicaciones to service_role;

do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_publicaciones is
  'Fork AutoVenta: o calendário de conteúdo da agência (migration 9912). Só o servidor cria; só um administrador aprova; editar o aprovado devolve a rascunho.';
comment on table public.autoventa_contenido_semanas is
  'Fork AutoVenta: a geração de cada semana de conteúdo (migration 9912). Uma linha por organização e semana, para o cron e o botão não gerarem em dobro.';

notify pgrst, 'reload schema';
