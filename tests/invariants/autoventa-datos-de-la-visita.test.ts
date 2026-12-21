import { beforeAll, describe, expect, it } from "vitest";

import { sql } from "./gov-helpers";

/**
 * FORK AUTOVENTA — os dados da visita no embudo "Ventas" (migration 9906), no
 * banco de verdade.
 *
 * O que precisa ser verdade para o aviso da concessionária ter o que mostrar:
 *   - a organização nova nasce com `auto_de_interes` e `forma_de_pago`, os dois
 *     legíveis pelo agente (`ia_pode_ler`);
 *   - semear de novo não duplica nem pisa um rótulo que a agência editou;
 *   - funil que já tinha campos próprios recebe os da visita depois deles.
 */
const ORG = "a0709906-0000-4000-8000-000000000001";

beforeAll(() => {
  sql(`
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG}','autoventa-9906','Agencia Visita','Agencia Visita','America/Argentina/Buenos_Aires');
  `);
});

describe("9906: os campos da visita no embudo Ventas", () => {
  it("a organização nova nasce com os dois campos, legíveis pelo agente", () => {
    const out = sql(`
      select string_agg(f->>'key' || ':' || (f->>'type') || ':' || coalesce(f->>'ia_pode_ler', 'null'), ',' order by ord)
        from crm_pipelines p, jsonb_array_elements(p.settings->'fields') with ordinality as x(f, ord)
       where p.organization_id='${ORG}' and p.slug='ventas' and f->>'key' in ('auto_de_interes', 'forma_de_pago');
    `);
    expect(out).toBe("auto_de_interes:text:true,forma_de_pago:select:true");
  });

  it("forma_de_pago oferece contado, financiado e otro, com apelidos para as grafias do cliente", () => {
    const out = sql(`
      select string_agg(o->>'value', ',' order by ord)
        from crm_pipelines p,
             jsonb_array_elements(p.settings->'fields') f,
             jsonb_array_elements(f->'options') with ordinality as x(o, ord)
       where p.organization_id='${ORG}' and p.slug='ventas' and f->>'key'='forma_de_pago';
      select (o->'aliases') ? 'cuotas'
        from crm_pipelines p,
             jsonb_array_elements(p.settings->'fields') f,
             jsonb_array_elements(f->'options') o
       where p.organization_id='${ORG}' and p.slug='ventas' and f->>'key'='forma_de_pago' and o->>'value'='financiado';
    `).split("\n");
    expect(out).toEqual(["contado,financiado,otro", "t"]);
  });

  it("semear de novo não duplica e não pisa o rótulo que a agência editou", () => {
    const out = sql(`
      update crm_pipelines p
         set settings = jsonb_set(p.settings, array['fields', (
               select (ord - 1)::text from jsonb_array_elements(p.settings->'fields') with ordinality as x(f, ord)
                where f->>'key' = 'forma_de_pago'), 'label'], '"Cómo paga"')
       where p.organization_id='${ORG}' and p.slug='ventas';
      select public.fn_autoventa_sembrar_embudo_ventas('${ORG}') is not null;
      select count(*) filter (where f->>'key' in ('auto_de_interes', 'forma_de_pago')) || '|' ||
             max(f->>'label') filter (where f->>'key' = 'forma_de_pago')
        from crm_pipelines p, jsonb_array_elements(p.settings->'fields') f
       where p.organization_id='${ORG}' and p.slug='ventas';
    `).split("\n");
    expect(out.at(-1)).toBe("2|Cómo paga");
  });

  it("funil que já tinha campos próprios recebe os da visita depois deles", () => {
    const out = sql(`
      select string_agg(f->>'key', ',' order by ord)
        from jsonb_array_elements(public.fn_autoventa_sumar_campos_de_la_visita(
          '{"fields":[{"key":"forma_de_pago","label":"Pago","type":"text"},{"key":"color","label":"Color","type":"text"}],"lost_reasons":[]}'::jsonb
        ) -> 'fields') with ordinality as x(f, ord);
    `);
    expect(out).toBe("forma_de_pago,color,auto_de_interes");
  });
});
