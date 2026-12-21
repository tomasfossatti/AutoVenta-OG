import { beforeAll, describe, expect, it } from "vitest";

import { sql } from "./gov-helpers";

/**
 * FORK AUTOVENTA — a visita à agência (migration 9908, F0), no banco de verdade.
 *
 * O que precisa ser verdade para o agente marcar visitas e o lembrete sair:
 *   - a organização nova nasce com o tipo `visita-a-la-agencia` ativo, no fuso
 *     dela, com o lembrete suave 30 min antes, e os genéricos da 0185 inativos;
 *   - reaplicar (o `update.sh` reaplica o baseline) não religa nem desliga o
 *     que a agência mexeu, e não pisa o texto que ela editou;
 *   - a etapa passa a se chamar "Visita agendada", sem tocar no slug;
 *   - `organizations.settings` fica intocado;
 *   - uma organização não mexe na outra.
 */
/** As linhas de resultado, sem os "UPDATE 1" que o psql imprime nem o vazio de função `void`. */
function linhas(saida: string): string[] {
  return saida.split("\n").filter((l) => l !== "" && !/^(UPDATE|INSERT|DELETE) \d/.test(l));
}

const ORG = "a0709908-0000-4000-8000-000000000001";
const OUTRA = "a0709908-0000-4000-8000-000000000002";

beforeAll(() => {
  sql(`
    insert into organizations(id,slug,legal_name,display_name,timezone,settings) values
      ('${ORG}','autoventa-9908','Agencia Visita','Agencia Visita','America/Argentina/Cordoba','{}'::jsonb),
      ('${OUTRA}','autoventa-9908-b','Agencia Otra','Agencia Otra','America/Argentina/Buenos_Aires',
       '{"crm":{"telefone_de_ficha_vazia":false}}'::jsonb);
  `);
});

describe("9908: a visita à agência", () => {
  it("a organização nova nasce com a visita ativa, no fuso dela e com o lembrete de 30 min", () => {
    const out = sql(`
      select name || '|' || category || '|' || duration_minutes || '|' || location_kind || '|' ||
             service_timezone || '|' || reminder_enabled || '|' || reminder_minutes_before || '|' || is_active
        from calendar_event_types
       where organization_id='${ORG}' and slug='visita-a-la-agencia';
    `);
    expect(out).toBe("Visita a la agencia|visita|45|in_person|America/Argentina/Cordoba|true|30|true");
  });

  it("o lembrete convida para um café e só usa chaves que o cron conhece", () => {
    const corpo = sql(`
      select reminder_body from calendar_event_types
       where organization_id='${ORG}' and slug='visita-a-la-agencia';
    `);
    expect(corpo).toContain("tomar un café");
    const chaves = [...corpo.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);
    expect(chaves).toEqual(["hora", "titulo"]);
    expect(corpo.startsWith("¡Hola! ")).toBe(true);
    expect(corpo).not.toMatch(/test drive/i);
  });

  it("os genéricos da 0185 nascem inativos, e nada é apagado", () => {
    const out = sql(`
      select string_agg(slug || ':' || is_active, ',' order by slug)
        from calendar_event_types
       where organization_id='${ORG}' and slug in ('atendimento', 'consulta', 'reuniao');
    `);
    expect(out).toBe("atendimento:false,consulta:false,reuniao:false");
  });

  it("semear de novo não religa, não desliga e não pisa o texto editado", () => {
    const out = sql(`
      update calendar_event_types set is_active = true
       where organization_id='${ORG}' and slug='reuniao';
      update calendar_event_types set reminder_body = 'Te esperamos, {{primeiro_nome}}'
       where organization_id='${ORG}' and slug='visita-a-la-agencia';
      select public.fn_autoventa_semear_visita('${ORG}');
      select string_agg(slug || ':' || is_active, ',' order by slug)
        from calendar_event_types
       where organization_id='${ORG}' and slug in ('reuniao', 'visita-a-la-agencia');
      select reminder_body from calendar_event_types
       where organization_id='${ORG}' and slug='visita-a-la-agencia';
    `);
    expect(linhas(out)).toEqual(["f", "reuniao:true,visita-a-la-agencia:true", "Te esperamos, {{primeiro_nome}}"]);
  });

  it("a etapa passa a se chamar Visita agendada, e um nome editado fica", () => {
    const out = sql(`
      select name || '|' || slug from crm_stages
       where organization_id='${ORG}' and slug='visita_o_test_drive';
      update crm_stages set name = 'Viene a la agencia'
       where organization_id='${ORG}' and slug='visita_o_test_drive';
      select public.fn_autoventa_renombrar_etapa_de_visita('${ORG}');
      select name from crm_stages
       where organization_id='${ORG}' and slug='visita_o_test_drive';
    `);
    expect(linhas(out)).toEqual(["Visita agendada|visita_o_test_drive", "Viene a la agencia"]);
  });

  it("não mexe nos settings da organização (o WhatsApp automático se liga na tela)", () => {
    const out = sql(`
      select string_agg(slug || ':' || coalesce(settings->'crm', 'null'::jsonb)::text, ',' order by id)
        from organizations where id in ('${ORG}', '${OUTRA}');
    `);
    expect(out).toBe('autoventa-9908:null,autoventa-9908-b:{"telefone_de_ficha_vazia": false}');
  });

  it("uma organização não mexe na outra", () => {
    const out = sql(`
      update calendar_event_types set duration_minutes = 90
       where organization_id='${ORG}' and slug='visita-a-la-agencia';
      select duration_minutes || '|' || service_timezone from calendar_event_types
       where organization_id='${OUTRA}' and slug='visita-a-la-agencia';
    `);
    expect(linhas(out)).toEqual(["45|America/Argentina/Buenos_Aires"]);
  });

  it("quem não é o servidor não chama o semeador", () => {
    const out = sql(`
      select string_agg(r || ':' || has_function_privilege(r, 'public.fn_autoventa_semear_visita(uuid, uuid)', 'execute'), ',' order by r)
        from unnest(array['anon', 'authenticated', 'service_role']) as r;
    `);
    expect(out).toBe("anon:false,authenticated:false,service_role:true");
  });
});
