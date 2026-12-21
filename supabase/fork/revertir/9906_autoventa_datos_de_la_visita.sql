-- Reverte a migration 9906 (fork AutoVenta): tira do embudo "Ventas" os campos
-- da visita (`auto_de_interes` e `forma_de_pago`) e apaga as funções que os
-- semeiam. Os VALORES já preenchidos nos negócios
-- (`crm_leads.custom_fields.auto_de_interes` / `.forma_de_pago`) ficam no
-- jsonb, sem definição que os desenhe.
--
-- Aplicar à mão: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/fork/revertir/9906_autoventa_datos_de_la_visita.sql
-- ⚠️ Tire também o apêndice 9906 do baseline do fork, senão o próximo
-- `update.sh` recria os campos.
-- ⚠️ Antes de apagar as funções, este script devolve o semeador ao corpo da
-- 9904 (só os campos do usado); sem isso, `fn_autoventa_sembrar_embudo_ventas`
-- chamaria uma função que não existe mais e a criação de organização falharia.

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
     set settings = public.fn_autoventa_sumar_campos_del_usado(settings)
   where id = v_pipeline_id
     and settings is distinct from public.fn_autoventa_sumar_campos_del_usado(settings);

  return v_pipeline_id;
end
$fn$;

revoke execute on function public.fn_autoventa_sembrar_embudo_ventas(uuid) from public, anon;
grant execute on function public.fn_autoventa_sembrar_embudo_ventas(uuid) to authenticated, service_role;

update public.crm_pipelines p
   set settings = p.settings || jsonb_build_object('fields', coalesce((
         select jsonb_agg(c order by ord)
           from jsonb_array_elements(p.settings -> 'fields') with ordinality as x(c, ord)
          where c ->> 'key' not in ('auto_de_interes', 'forma_de_pago')
       ), '[]'::jsonb))
 where p.slug = 'ventas' and jsonb_typeof(p.settings -> 'fields') = 'array';

drop function if exists public.fn_autoventa_sumar_campos_de_la_visita(jsonb);
drop function if exists public.fn_autoventa_campos_de_la_visita();

notify pgrst, 'reload schema';
