-- manifest: Fork AutoVenta — os dados que a concessionária precisa para preparar a visita: o embudo "Ventas" ganha `auto_de_interes` (a unidade que o cliente quer, antes de qualquer seña) e `forma_de_pago` (contado, financiado ou otro), os dois legíveis e graváveis pelo agente via `crm_update_lead`, sem pisar o que a agência já editou.
--
-- 9906 — datos de la visita.
--
-- POR QUE CAMPOS DO FUNIL, E NÃO UMA TABELA OU UM VÍNCULO.
--
--   Antes da seña, nada guardava qual auto o cliente quer: só
--   `autoventa_senas.product_id` aponta para `catalog_products`, e a seña é o
--   fim da conversa, não o começo. `crm_lead_links` não serve: o CHECK de
--   `target_kind` não aceita produto, e `external` seria um polimórfico sem FK.
--   O auto de interés é o que o CLIENTE disse ("la Hilux SRV 2021"), igual ao
--   usado (9904), e mora no mesmo lugar: `crm_pipelines.settings.fields`. A
--   ficha, o card e o agente já sabem ler e escrever esses campos.
--
--   `fn_autoventa_sumar_campos_de_la_visita` acrescenta só as chaves que
--   faltam, DEPOIS das que existem: quem editou um rótulo não perde a edição.
--
-- Reverter: `supabase/fork/revertir/9906_autoventa_datos_de_la_visita.sql`.

-- ─── 1. Os campos da visita ──────────────────────────────────────────────────

create or replace function public.fn_autoventa_campos_de_la_visita()
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select jsonb_build_array(
    jsonb_build_object('key', 'auto_de_interes', 'label', 'Auto de interés', 'type', 'text', 'ia_pode_ler', true),
    jsonb_build_object('key', 'forma_de_pago', 'label', 'Forma de pago', 'type', 'select', 'ia_pode_ler', true,
      'options', jsonb_build_array(
        jsonb_build_object('value', 'contado', 'label', 'Contado',
          'aliases', jsonb_build_array('efectivo', 'transferencia', 'de contado')),
        jsonb_build_object('value', 'financiado', 'label', 'Financiado',
          'aliases', jsonb_build_array('financiacion', 'financiación', 'cuotas', 'credito', 'crédito', 'prendario')),
        jsonb_build_object('value', 'otro', 'label', 'Otro')))
  );
$fn$;

revoke execute on function public.fn_autoventa_campos_de_la_visita() from public, anon;
grant execute on function public.fn_autoventa_campos_de_la_visita() to authenticated, service_role;

-- Acrescenta ao `settings` de um funil os campos da visita que ainda não estão
-- lá, pela chave. Não reescreve nem reordena os que já existem.
create or replace function public.fn_autoventa_sumar_campos_de_la_visita(p_settings jsonb)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $fn$
  with atual as (
    select coalesce(p_settings, '{}'::jsonb) as s,
           case when jsonb_typeof(p_settings -> 'fields') = 'array' then p_settings -> 'fields' else '[]'::jsonb end as campos
  ),
  faltam as (
    select coalesce(jsonb_agg(novo order by ord), '[]'::jsonb) as lista
      from atual,
           jsonb_array_elements(public.fn_autoventa_campos_de_la_visita()) with ordinality as n(novo, ord)
     where not exists (
       select 1 from jsonb_array_elements(atual.campos) as c(campo)
        where c.campo ->> 'key' = novo ->> 'key'
     )
  )
  select atual.s || jsonb_build_object('fields', atual.campos || faltam.lista)
    from atual, faltam;
$fn$;

revoke execute on function public.fn_autoventa_sumar_campos_de_la_visita(jsonb) from public, anon;
grant execute on function public.fn_autoventa_sumar_campos_de_la_visita(jsonb) to authenticated, service_role;

-- O semeador do embudo (9901, 9904) passa a semear também os campos da visita.
-- Mesmo corpo da 9904; muda só a última atualização, que agora soma os dois
-- conjuntos: primeiro o usado, depois a visita.
create or replace function public.fn_autoventa_sembrar_embudo_ventas(p_organization_id uuid)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_pipeline_id uuid;
  v_position numeric := 1000;
  r record;
begin
  select id into v_pipeline_id
    from public.crm_pipelines
   where organization_id = p_organization_id and slug = 'ventas';

  if v_pipeline_id is null then
    -- Um padrão por organização (índice parcial): o "Ventas" só assume o lugar
    -- quando ainda não há nenhum funil padrão.
    insert into public.crm_pipelines (organization_id, name, slug, is_default, position, vocabulary)
    values (
      p_organization_id,
      'Ventas',
      'ventas',
      not exists (
        select 1 from public.crm_pipelines
         where organization_id = p_organization_id and is_default and not is_archived
      ),
      1000,
      jsonb_build_object(
        'lead', 'Interesado', 'lead_plural', 'Interesados',
        'deal', 'Operación', 'deal_plural', 'Operaciones',
        'won', 'Vendido', 'lost', 'Perdido',
        'stage', 'Etapa', 'stage_plural', 'Etapas'
      )
    )
    returning id into v_pipeline_id;

    for r in
      select * from (values
        ('Consulta nueva',               'consulta_nueva',         false, false, 'new'),
        ('Respondida',                   'respondida',             false, false, 'contacted'),
        ('Calificando',                  'calificando',            false, false, 'qualifying'),
        ('Visita o test drive agendado', 'visita_o_test_drive',    false, false, 'qualified'),
        ('Tasación y negociación',       'tasacion_y_negociacion', false, false, 'negotiating'),
        ('Señado',                       'senado',                 false, false, null),
        ('Vendido',                      'vendido',                true,  false, 'won'),
        ('Perdido',                      'perdido',                false, true,  'lost')
      ) as t(stage_name, stage_slug, won, lost, hint)
    loop
      insert into public.crm_stages
        (organization_id, pipeline_id, name, slug, position, is_won, is_lost, agent_stage_hint)
      values
        (p_organization_id, v_pipeline_id, r.stage_name, r.stage_slug, v_position, r.won, r.lost, r.hint);
      v_position := v_position + 1000;
    end loop;
  end if;

  update public.crm_pipelines
     set settings = public.fn_autoventa_sumar_campos_de_la_visita(public.fn_autoventa_sumar_campos_del_usado(settings))
   where id = v_pipeline_id
     and settings is distinct from public.fn_autoventa_sumar_campos_de_la_visita(public.fn_autoventa_sumar_campos_del_usado(settings));

  return v_pipeline_id;
end
$fn$;

revoke execute on function public.fn_autoventa_sembrar_embudo_ventas(uuid) from public, anon;
grant execute on function public.fn_autoventa_sembrar_embudo_ventas(uuid) to authenticated, service_role;

-- Funis "Ventas" que já existem recebem os campos que faltam.
update public.crm_pipelines
   set settings = public.fn_autoventa_sumar_campos_de_la_visita(settings)
 where slug = 'ventas'
   and settings is distinct from public.fn_autoventa_sumar_campos_de_la_visita(settings);

notify pgrst, 'reload schema';
