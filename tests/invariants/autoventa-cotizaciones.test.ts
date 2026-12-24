import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql, writeCountAs } from "./gov-helpers";

/**
 * FORK AUTOVENTA — el registro de cotizaciones y el código del modelo en la unidad
 * (migration 9915), en la base de verdad.
 *
 *   - cada miembro lee solo las cotizaciones de su agencia; anon, ninguna;
 *   - nadie las escribe con su sesión: solo el servidor;
 *   - una cotización no puede apuntar al negocio de otra agencia, ni siquiera desde el servidor;
 *   - el código de la unidad va siempre acompañado de para qué vale;
 *   - reversión y migration se aplican una tras otra.
 */
const ORG_A = "a0709915-0000-4000-8000-000000000001";
const ORG_B = "a0709915-0000-4000-8000-000000000002";
const AGENT_A = "a0709915-1111-4000-8000-000000000001";
const ADMIN_B = "a0709915-1111-4000-8000-000000000002";
const LEAD_A = "a0709915-3333-4000-8000-000000000001";
const LEAD_B = "a0709915-3333-4000-8000-000000000002";
const PROD_A = "a0709915-4444-4000-8000-000000000001";

const insertar = (org: string, lead: string) =>
  `insert into autoventa_cotizaciones(organization_id,lead_id,unidad,fuente,codia,monto_cents,maximo_cents,cuotas)
   values ('${org}','${lead}','Fiat Strada 0 km','simulado',2,100000,200000,'[{"plazo":12,"cuotas_cents":[10000]}]')`;

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values
      ('${AGENT_A}','cotiza-vendedor-a@invariant.test'), ('${ADMIN_B}','cotiza-admin-b@invariant.test');
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG_A}','autoventa-9915-a','Agencia A','Agencia A','America/Argentina/Buenos_Aires'),
      ('${ORG_B}','autoventa-9915-b','Agencia B','Agencia B','America/Argentina/Buenos_Aires');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values
      ('${AGENT_A}','${ORG_A}','agent',now()), ('${ADMIN_B}','${ORG_B}','admin',now());
    insert into crm_leads(id,organization_id,pipeline_id,stage_id,title,position_in_stage)
      select v.id, v.org, p.id, (select s.id from crm_stages s where s.pipeline_id = p.id order by s.position limit 1), 'Operación', 1000
        from (values ('${LEAD_A}'::uuid,'${ORG_A}'::uuid), ('${LEAD_B}'::uuid,'${ORG_B}'::uuid)) as v(id, org)
        cross join lateral (select id from crm_pipelines where organization_id = v.org order by is_default desc limit 1) p;
    insert into catalog_products(id,organization_id,codigo,nome,preco_cents,moeda) values ('${PROD_A}','${ORG_A}','A1','Auto',100,'ARS');
    insert into catalog_vehicle_details(product_id,organization_id,condicion,estado) values ('${PROD_A}','${ORG_A}','0km','disponible');
    ${insertar(ORG_A, LEAD_A)}; ${insertar(ORG_B, LEAD_B)};
  `);
});

describe("9915: las cotizaciones son de cada agencia", () => {
  it("cada una lee la suya y ninguna ajena", () => {
    for (const [usuario, propia, ajena] of [[AGENT_A, ORG_A, ORG_B], [ADMIN_B, ORG_B, ORG_A]] as const) {
      expect(countAs(usuario, `select count(*) from autoventa_cotizaciones where organization_id='${propia}';`)).toBe(1);
      expect(countAs(usuario, `select count(*) from autoventa_cotizaciones where organization_id='${ajena}';`)).toBe(0);
    }
    expect(() => sql(`set role anon; select count(*) from autoventa_cotizaciones;`)).toThrow();
  });

  it("nadie las escribe ni las cambia con su sesión", () => {
    for (const dml of [insertar(ORG_A, LEAD_A), `update autoventa_cotizaciones set monto_cents=1`, `delete from autoventa_cotizaciones`]) {
      expect(() => writeCountAs(AGENT_A, dml)).toThrow(/permission denied/);
    }
  });

  it("ni el servidor puede colgarla del negocio de otra agencia", () => {
    expect(() => sql(`${insertar(ORG_A, LEAD_B)};`)).toThrow(/financiacion_de_outra_organizacao/);
  });
});

describe("9915: el código del modelo en la unidad", () => {
  const poner = (codia: string, para: string) =>
    sql(`update catalog_vehicle_details set codia=${codia}, codia_para=${para} where product_id='${PROD_A}';`);

  it("no se guarda sin decir para qué vale", () => {
    expect(() => poner("170871", "null")).toThrow();
    expect(() => poner("0", "'manual|FIAT'")).toThrow();
    poner("170871", "'manual|FIAT'");
    poner("null", "null");
  });

  it("reaplicar la migration no pierde nada; revertirla y volver deja todo igual", () => {
    const migration = readFileSync("supabase/migrations/20261224120000_9915_autoventa_cotizaciones.sql", "utf8");
    sql(migration);
    expect(sql(`select count(*) from autoventa_cotizaciones where organization_id='${ORG_A}';`)).toBe("1");
    // La 9916 depende de esta: se revierte antes.
    const revertir = ["9916_autoventa_precalificaciones", "9915_autoventa_cotizaciones"]
      .map((f) => readFileSync(`supabase/fork/revertir/${f}.sql`, "utf8"))
      .join("\n");
    sql(`begin; ${revertir} ${migration} rollback;`);
    expect(sql(`select count(*) from autoventa_cotizaciones where organization_id='${ORG_A}';`)).toBe("1");
  });
});
