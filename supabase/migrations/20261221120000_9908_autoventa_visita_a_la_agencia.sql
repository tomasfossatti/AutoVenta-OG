-- manifest: Fork AutoVenta — toda organização ganha o tipo de agendamento "Visita a la agencia" (45 min, fuso da organização, lembrete suave 30 min antes) para o agente marcar visitas na agenda própria; os três tipos genéricos em português ficam inativos quando a visita nasce e a etapa "Visita o test drive agendado" passa a se chamar "Visita agendada".
--
-- 9908 — a visita à agência (F0 do plano de 30 dias).
--
-- O QUE JÁ EXISTIA E É REAPROVEITADO.
--
--   As ferramentas de agenda (`crm_find_free_slots`, `crm_book_appointment`…)
--   já vêm no pacote `vender`, com que o agente do onboarding nasce. O lembrete
--   já existe (`app/api/v1/cron/agenda-reminder`, a cada 5 min): lê
--   `reminder_enabled`, `reminder_minutes_before` e `reminder_body` do tipo. O
--   que faltava era um tipo que servisse a uma concessionária: a 0185 semeia
--   Consulta, Reunião e Atendimento, em português, com o lembrete desligado e o
--   fuso `America/Sao_Paulo` (default da coluna).
--
-- POR QUE OS GENÉRICOS SÓ SÃO DESATIVADOS QUANDO A VISITA NASCE.
--
--   O `update.sh` reaplica o `baseline.sql` inteiro a cada atualização. Um
--   `update ... set is_active = false` solto desligaria de novo, a cada versão,
--   o tipo que a agência religou. Por isso a desativação mora dentro do mesmo
--   `if found` do insert da visita: acontece uma vez, na organização que ainda
--   não tinha a visita. Nada é apagado.
--
-- O TEXTO DO LEMBRETE.
--
--   Decisão do Tomás (21/12/2026): suave, convidando para um café. As chaves
--   são as de `pecasDoLembrete` (`hora`, `titulo`). O `endereco` e o
--   `primeiro_nome` ficam de fora: sem local cadastrado o endereço sai vazio, e
--   contato sem nome daria "¡Hola ! Te esperamos" (quem chega por rede social
--   às vezes tem só o usuário, como "juan.perez_99"). O agente marca
--   a visita com o título = a unidade ("Toyota Hilux 2021").
--
-- O RESPONSÁVEL.
--
--   Sem `default_owner_user_id` não há jornada e não há horário
--   (`lib/agenda/consulta.ts`, código `sem_responsavel`). No trigger da
--   organização nova ainda não há membros (a 0185 explica), então fica NULL e
--   é escolhido em Agenda. No backfill, se a organização tem UM só admin ou
--   gerente ativo, ele vira o responsável.
--
-- O WHATSAPP DE QUEM ESCREVE POR INSTAGRAM OU MESSENGER.
--
--   O lembrete precisa de um telefone na ficha. O agente pede o WhatsApp e o
--   grava com `crm_propose_contact_field`, que só grava sozinho com
--   `settings.crm.telefone_de_ficha_vazia` ligado; desligado (o padrão), vira
--   proposta para uma pessoa conferir. Esta migration NÃO liga a opção: mexer
--   em `organizations.settings` de toda organização nova quebra quem confia que
--   ninguém toca nas chaves dela (`aparencia-da-organizacao`,
--   `cliente-nasce-do-agendamento`). Ligar é passo da implantação, na tela de
--   Atendimento, junto com o responsável e a jornada.
--
-- A ORDEM DOS GATILHOS.
--
--   Gatilhos do mesmo evento disparam em ordem alfabética de nome. Este precisa
--   rodar DEPOIS de `trg_seed_default_pipeline_for_org` (cria a etapa que ele
--   renomeia) e de `trg_semear_tipos_de_agendamento` (cria os genéricos que ele
--   desativa) — daí o prefixo `trg_zz_`.
--
-- Reverter: `supabase/fork/revertir/9908_autoventa_visita_a_la_agencia.sql`.

create or replace function public.fn_autoventa_texto_del_recordatorio_de_visita()
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select '¡Hola! Te esperamos hoy a las {{hora}} para tomar un café y charlar tranquilos sobre el auto que te interesa ({{titulo}}). Cualquier cosa, escribinos por acá.'::text;
$fn$;

revoke execute on function public.fn_autoventa_texto_del_recordatorio_de_visita() from public, anon;
grant execute on function public.fn_autoventa_texto_del_recordatorio_de_visita() to authenticated, service_role;

create or replace function public.fn_autoventa_semear_visita(p_organization_id uuid, p_responsable uuid default null)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_fuso text;
begin
  select coalesce(nullif(timezone, ''), 'America/Argentina/Buenos_Aires')
    into v_fuso
    from public.organizations
   where id = p_organization_id;

  if v_fuso is null then
    return false;
  end if;

  insert into public.calendar_event_types
    (organization_id, name, slug, category, description, duration_minutes,
     minimum_notice_minutes, booking_window_days, location_kind, service_timezone,
     reminder_enabled, reminder_minutes_before, reminder_body, default_owner_user_id, position)
  values
    (p_organization_id, 'Visita a la agencia', 'visita-a-la-agencia', 'visita',
     'El interesado viene a la agencia a ver una unidad del stock.', 45,
     60, 14, 'in_person', v_fuso,
     true, 30, public.fn_autoventa_texto_del_recordatorio_de_visita(), p_responsable, 500)
  on conflict (organization_id, slug) do nothing;

  if not found then
    return false;
  end if;

  -- Uma vez só, junto com a visita (ver o cabeçalho).
  update public.calendar_event_types
     set is_active = false
   where organization_id = p_organization_id
     and slug in ('consulta', 'reuniao', 'atendimento')
     and is_active;

  return true;
end
$fn$;

revoke execute on function public.fn_autoventa_semear_visita(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_autoventa_semear_visita(uuid, uuid) to service_role;

-- O rótulo da etapa, só enquanto ninguém o editou. O slug não muda.
create or replace function public.fn_autoventa_renombrar_etapa_de_visita(p_organization_id uuid)
returns void
language sql
set search_path = public, pg_temp
as $fn$
  update public.crm_stages
     set name = 'Visita agendada'
   where organization_id = p_organization_id
     and slug = 'visita_o_test_drive'
     and name = 'Visita o test drive agendado';
$fn$;

revoke execute on function public.fn_autoventa_renombrar_etapa_de_visita(uuid) from public, anon, authenticated;
grant execute on function public.fn_autoventa_renombrar_etapa_de_visita(uuid) to service_role;

create or replace function public.fn_autoventa_visita_en_la_org_nueva()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  perform public.fn_autoventa_semear_visita(new.id);
  perform public.fn_autoventa_renombrar_etapa_de_visita(new.id);
  return new;
end
$fn$;

revoke execute on function public.fn_autoventa_visita_en_la_org_nueva() from public, anon, authenticated;
grant execute on function public.fn_autoventa_visita_en_la_org_nueva() to service_role;

drop trigger if exists trg_zz_autoventa_visita_a_la_agencia on public.organizations;
create trigger trg_zz_autoventa_visita_a_la_agencia
  after insert on public.organizations
  for each row
  execute function public.fn_autoventa_visita_en_la_org_nueva();

-- Backfill: as organizações que já existem. `on conflict do nothing` dentro da
-- função deixa reaplicar sem duplicar e sem tocar em quem já tem a visita.
do $$
declare
  o record;
  v_responsable uuid;
begin
  for o in
    select id from public.organizations
     where not exists (
       select 1 from public.calendar_event_types t
        where t.organization_id = organizations.id and t.slug = 'visita-a-la-agencia'
     )
  loop
    select case when count(*) = 1 then (array_agg(u.user_id))[1] end
      into v_responsable
      from public.user_organizations u
     where u.organization_id = o.id
       and u.revoked_at is null
       and u.role in ('admin', 'manager');

    perform public.fn_autoventa_semear_visita(o.id, v_responsable);
  end loop;
end
$$;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.fn_autoventa_renombrar_etapa_de_visita(o.id);
  end loop;
end
$$;

comment on function public.fn_autoventa_semear_visita(uuid, uuid) is
  'Fork AutoVenta: semeia o tipo "Visita a la agencia" (lembrete 30 min antes, fuso da organização). Quando a visita nasce, desativa uma vez os genéricos da 0185. `on conflict do nothing`: nunca sobrescreve o que a agência editou.';

notify pgrst, 'reload schema';
