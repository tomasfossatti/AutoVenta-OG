-- manifest: Fork AutoVenta — pré-qualificação do prendário: nasce `autoventa_precalificaciones`, uma linha por consulta que o cliente autorizou por escrito, com o resultado que o vendedor carrega. Sem a tabela, a autorização e a pendência ficariam só na conversa.
--
-- 9916 — a solicitação de pré-qualificação do crédito.
--
-- O DNI NÃO se copia para cá: `dni_message_id` aponta para a mensagem em que o
-- cliente o escreveu, e a anonimização da conversa o apaga nos dois lugares de
-- uma vez. O consentimento guarda o texto exato que o cliente leu, a mensagem com
-- que aceitou e a hora.
--
-- Resultado `no_aprobada` é interno: não há mensagem automática para ele
-- (`lib/autoventa/precalificacion/resultado.ts`). Motivos e dívidas que a
-- financeira mostra não têm coluna de propósito.
--
-- Só o servidor grava; a organização lê. A conferência do negócio reaproveita a
-- função da 9915.
--
-- Reverter: `supabase/fork/revertir/9916_autoventa_precalificaciones.sql`.

create table if not exists public.autoventa_precalificaciones (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  cotizacion_id uuid references public.autoventa_cotizaciones(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  dni_message_id uuid references public.messages(id) on delete set null,
  consentimiento_message_id uuid references public.messages(id) on delete set null,
  consentimiento_texto text not null,
  consentimiento_en timestamptz not null,
  estado text not null default 'pendiente',
  resultado text,
  resuelta_por uuid references auth.users(id) on delete set null,
  resuelta_en timestamptz,
  -- A mensagem com que o cliente soube do último resultado.
  resultado_message_id uuid references public.messages(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint autoventa_precalificaciones_estado_check check (estado in ('pendiente', 'resuelta', 'cancelada')),
  constraint autoventa_precalificaciones_resultado_check check (
    resultado is null or resultado in ('pre_aprobada', 'requiere_analisis', 'requiere_garante', 'no_aprobada')
  ),
  constraint autoventa_precalificaciones_resuelta_check check (
    (estado = 'pendiente' and resultado is null and resuelta_en is null)
    or (estado = 'resuelta' and resultado is not null and resuelta_en is not null)
    or estado = 'cancelada'
  )
);

create unique index if not exists autoventa_precalificaciones_pendiente_unica
  on public.autoventa_precalificaciones (lead_id) where estado = 'pendiente';
create index if not exists autoventa_precalificaciones_lead_idx
  on public.autoventa_precalificaciones (organization_id, lead_id, created_at desc);

drop trigger if exists trg_autoventa_precalificacion_conferir on public.autoventa_precalificaciones;
create trigger trg_autoventa_precalificacion_conferir
  before insert or update on public.autoventa_precalificaciones
  for each row execute function public.fn_autoventa_financiacion_conferir();

alter table public.autoventa_precalificaciones enable row level security;

drop policy if exists autoventa_precalificaciones_select on public.autoventa_precalificaciones;
create policy autoventa_precalificaciones_select on public.autoventa_precalificaciones
  for select using (
    (organization_id in (select public.fn_user_org_ids())) or (select public.fn_is_platform_admin())
  );

revoke all on public.autoventa_precalificaciones from anon, authenticated;
grant select on public.autoventa_precalificaciones to authenticated;
grant all on public.autoventa_precalificaciones to service_role;

do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_precalificaciones is
  'Fork AutoVenta: consultas de crédito que o cliente autorizou e o resultado que o vendedor carregou (migration 9916). O DNI fica só na mensagem apontada por `dni_message_id`.';

notify pgrst, 'reload schema';
