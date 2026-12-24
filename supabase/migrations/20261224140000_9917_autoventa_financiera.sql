-- manifest: Fork AutoVenta — conexão de cada agência com a sua financeira: nasce `autoventa_financieras`, com o usuário e a senha cifrados por organização e o último problema da conexão. Uma VPS atende várias agências, então a credencial não pode ficar no `.env`.
--
-- 9917 — o usuário da agência na financeira.
--
-- Mesma postura de `map_provider_credentials` (0504): só o servidor lê e grava.
-- RLS ligada sem policies, e nenhum GRANT para quem entra pela tela. Usuário e
-- senha vão juntos num único texto cifrado com AES-256-GCM (`AI_CRED_AES_KEY`,
-- `lib/crypto/aes_gcm.ts`); a tela só sabe se estão carregados e desde quando.
--
-- `ultimo_error` guarda um código fechado, nunca a resposta da financeira.
--
-- Reverter: `supabase/fork/revertir/9917_autoventa_financiera.sql`.

create table if not exists public.autoventa_financieras (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  credenciales_encrypted bytea not null,
  credenciales_iv bytea not null,
  credenciales_tag bytea not null,
  activa boolean not null default false,
  ultimo_error text,
  ultimo_error_en timestamptz,
  actualizada_por uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint autoventa_financieras_error_check check (
    ultimo_error is null
    or ultimo_error in ('sesion_vencida', 'sin_respuesta', 'formato_distinto', 'falta_captura', 'error_de_la_financiera', 'credenciales_ilegibles')
  )
);

alter table public.autoventa_financieras enable row level security;
revoke all on public.autoventa_financieras from anon, authenticated;
grant select, insert, update, delete on public.autoventa_financieras to service_role;

do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

comment on table public.autoventa_financieras is
  'Fork AutoVenta: usuário e senha de cada agência na financeira, cifrados. Server-side only: sem policies e sem GRANT de sessão (migration 9917).';

notify pgrst, 'reload schema';
