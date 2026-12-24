import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql, writeCountAs } from "./gov-helpers";

/**
 * FORK AUTOVENTA — las precalificaciones (migration 9916), en la base de verdad:
 * cada agencia lee las suyas, nadie las escribe con su sesión, hay una sola
 * pendiente por negocio y el DNI se borra con la anonimización del contacto.
 */
const ORG_A = "a0709916-0000-4000-8000-000000000001";
const ORG_B = "a0709916-0000-4000-8000-000000000002";
const AGENT_A = "a0709916-1111-4000-8000-000000000001";
const ADMIN_B = "a0709916-1111-4000-8000-000000000002";
const CONTACTO_A = "a0709916-2222-4000-8000-000000000001";
const LEAD_A = "a0709916-3333-4000-8000-000000000001";
const LEAD_B = "a0709916-3333-4000-8000-000000000002";
const CANAL_A = "a0709916-5555-4000-8000-000000000001";
const CONV_A = "a0709916-6666-4000-8000-000000000001";
const MENSAJE_A = "a0709916-7777-4000-8000-000000000001";

const insertar = (org: string, lead: string, dni = "null") =>
  `insert into autoventa_precalificaciones(organization_id,lead_id,consentimiento_texto,consentimiento_en,dni_message_id)
   values ('${org}','${lead}','Texto',now(),${dni})`;

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values
      ('${AGENT_A}','preca-vendedor-a@invariant.test'), ('${ADMIN_B}','preca-admin-b@invariant.test');
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG_A}','autoventa-9916-a','Agencia A','Agencia A','America/Argentina/Buenos_Aires'),
      ('${ORG_B}','autoventa-9916-b','Agencia B','Agencia B','America/Argentina/Buenos_Aires');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values
      ('${AGENT_A}','${ORG_A}','agent',now()), ('${ADMIN_B}','${ORG_B}','admin',now());
    insert into contacts(id,organization_id,name) values ('${CONTACTO_A}','${ORG_A}','Cliente de prueba');
    insert into crm_leads(id,organization_id,pipeline_id,stage_id,title,position_in_stage,contact_id)
      select v.id, v.org, p.id, (select s.id from crm_stages s where s.pipeline_id = p.id order by s.position limit 1), 'Operación', 1000, v.contacto
        from (values ('${LEAD_A}'::uuid,'${ORG_A}'::uuid,'${CONTACTO_A}'::uuid), ('${LEAD_B}'::uuid,'${ORG_B}'::uuid,null)) as v(id, org, contacto)
        cross join lateral (select id from crm_pipelines where organization_id = v.org order by is_default desc limit 1) p;
    insert into channel_sessions(id,organization_id,waha_session_name,webhook_secret_encrypted)
      values ('${CANAL_A}','${ORG_A}','preca-9916-a','\\x00'::bytea);
    insert into conversations(id,organization_id,contact_id,channel_session_id) values ('${CONV_A}','${ORG_A}','${CONTACTO_A}','${CANAL_A}');
    insert into messages(id,organization_id,conversation_id,contact_id,channel_session_id,direction,type,status,body,sent_via)
      values ('${MENSAJE_A}','${ORG_A}','${CONV_A}','${CONTACTO_A}','${CANAL_A}','inbound','text','delivered','ACEPTO 30123456','external_device');
    ${insertar(ORG_A, LEAD_A, `'${MENSAJE_A}'`)}; ${insertar(ORG_B, LEAD_B)};
  `);
});

describe("9916: las precalificaciones son de cada agencia", () => {
  it("cada una lee la suya y ninguna ajena", () => {
    for (const [usuario, propia, ajena] of [[AGENT_A, ORG_A, ORG_B], [ADMIN_B, ORG_B, ORG_A]] as const) {
      expect(countAs(usuario, `select count(*) from autoventa_precalificaciones where organization_id='${propia}';`)).toBe(1);
      expect(countAs(usuario, `select count(*) from autoventa_precalificaciones where organization_id='${ajena}';`)).toBe(0);
    }
    expect(() => sql(`set role anon; select count(*) from autoventa_precalificaciones;`)).toThrow();
  });

  it("nadie las escribe ni las cambia con su sesión", () => {
    for (const dml of [insertar(ORG_A, LEAD_A), `update autoventa_precalificaciones set estado='cancelada'`, `delete from autoventa_precalificaciones`]) {
      expect(() => writeCountAs(AGENT_A, dml)).toThrow(/permission denied/);
    }
  });

  it("ni el servidor la cuelga de otra agencia, la duplica o la deja sin resultado", () => {
    expect(() => sql(`${insertar(ORG_A, LEAD_B)};`)).toThrow(/financiacion_de_outra_organizacao/);
    expect(() => sql(`${insertar(ORG_A, LEAD_A)};`)).toThrow(/pendiente_unica/);
    expect(() => sql(`update autoventa_precalificaciones set estado='resuelta' where lead_id='${LEAD_A}';`)).toThrow(/resuelta_check/);
  });

  it("reaplicar y revertir la migration no pierde nada", () => {
    const migration = readFileSync("supabase/migrations/20261224130000_9916_autoventa_precalificaciones.sql", "utf8");
    sql(migration);
    sql(`begin; ${readFileSync("supabase/fork/revertir/9916_autoventa_precalificaciones.sql", "utf8")} ${migration} rollback;`);
    expect(sql(`select count(*) from autoventa_precalificaciones where organization_id='${ORG_A}';`)).toBe("1");
  });

  it("anonimizar al contacto borra el DNI: no hay otra copia", () => {
    const dni = `select count(*) from autoventa_precalificaciones p join messages m on m.id = p.dni_message_id where p.lead_id='${LEAD_A}' and m.body like '%30123456%';`;
    expect(sql(dni)).toBe("1");
    sql(`update contacts set is_anonymized = true, anonymized_at = now() where id='${CONTACTO_A}';`);
    expect(sql(dni)).toBe("0");
  });
});
