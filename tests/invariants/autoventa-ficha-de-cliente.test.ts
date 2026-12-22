import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql } from "./gov-helpers";

/**
 * FORK AUTOVENTA, F1 — a ficha da agência (`autoventa_fichas`, migration 9909),
 * no banco de verdade.
 *
 *   - todo membro lê a ficha da própria agência, e nenhuma outra;
 *   - só gerente para cima grava (insert e update); ninguém apaga;
 *   - anon não vê nada;
 *   - cada seção é um objeto JSON;
 *   - a reversão some com a tabela, e reaplicar a migration volta igual.
 */
const ORG_A = "a0709909-0000-4000-8000-000000000001";
const ORG_B = "a0709909-0000-4000-8000-000000000002";
const ORG_C = "a0709909-0000-4000-8000-000000000003";
const ADMIN_A = "a0709909-1111-4000-8000-000000000001";
const MANAGER_A = "a0709909-1111-4000-8000-000000000002";
const AGENT_A = "a0709909-1111-4000-8000-000000000003";
const VIEWER_A = "a0709909-1111-4000-8000-000000000004";
const MANAGER_B = "a0709909-1111-4000-8000-000000000005";

/** Roda um DML como usuário autenticado e devolve "ok", "rls", "0 filas" ou o erro. */
function como(userId: string, dml: string): string {
  try {
    const out = sql(`
      set role authenticated;
      select set_config('request.jwt.claims', '{"sub":"${userId}"}', false);
      ${dml};
    `);
    return /^(UPDATE|DELETE) 0$/m.test(out) ? "0 filas" : "ok";
  } catch (err) {
    const stderr = (err as { stderr?: string }).stderr ?? "";
    if (stderr.includes("row-level security")) return "rls";
    if (stderr.includes("permission denied")) return "sin_grant";
    return stderr;
  }
}

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values
      ('${ADMIN_A}','ficha-admin-a@invariant.test'),
      ('${MANAGER_A}','ficha-gerente-a@invariant.test'),
      ('${AGENT_A}','ficha-vendedor-a@invariant.test'),
      ('${VIEWER_A}','ficha-lector-a@invariant.test'),
      ('${MANAGER_B}','ficha-gerente-b@invariant.test');
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG_A}','autoventa-9909-a','Agencia A','Agencia A','America/Argentina/Buenos_Aires'),
      ('${ORG_B}','autoventa-9909-b','Agencia B','Agencia B','America/Argentina/Buenos_Aires'),
      ('${ORG_C}','autoventa-9909-c','Agencia C','Agencia C','America/Argentina/Buenos_Aires');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values
      ('${ADMIN_A}','${ORG_A}','admin',now()),
      ('${MANAGER_A}','${ORG_A}','manager',now()),
      ('${AGENT_A}','${ORG_A}','agent',now()),
      ('${VIEWER_A}','${ORG_A}','viewer',now()),
      ('${MANAGER_B}','${ORG_B}','manager',now());
    insert into autoventa_fichas(organization_id, negocio) values
      ('${ORG_A}', '{"direccion":"Calle A 1"}'),
      ('${ORG_B}', '{"direccion":"Calle B 2"}');
  `);
});

describe("9909: quién lee la ficha", () => {
  it("la organización nueva no tiene fila: la ficha nace vacía, sin gatillo", () => {
    expect(sql(`select count(*) from autoventa_fichas where organization_id='${ORG_C}'`)).toBe("0");
  });

  it.each([ADMIN_A, MANAGER_A, AGENT_A, VIEWER_A])("el miembro %s lee la de su agencia y no la de otra", (user) => {
    expect(countAs(user, `select count(*) from autoventa_fichas where organization_id='${ORG_A}'`)).toBe(1);
    expect(countAs(user, `select count(*) from autoventa_fichas where organization_id='${ORG_B}'`)).toBe(0);
  });

  it("anon no ve nada", () => {
    expect(() => sql(`set role anon; select count(*) from autoventa_fichas;`)).toThrow(/permission denied/);
  });
});

describe("9909: quién escribe la ficha", () => {
  it.each([AGENT_A, VIEWER_A])("el miembro %s no edita ni crea", (user) => {
    expect(como(user, `update autoventa_fichas set marca='{"tono":"x"}' where organization_id='${ORG_A}'`)).toBe("0 filas");
    expect(como(user, `insert into autoventa_fichas(organization_id) values ('${ORG_C}')`)).toBe("rls");
  });

  it.each([ADMIN_A, MANAGER_A])("el %s edita la de su agencia", (user) => {
    expect(
      como(user, `update autoventa_fichas set marca='{"tono":"Cercano"}', updated_by='${user}' where organization_id='${ORG_A}'`),
    ).toBe("ok");
    expect(sql(`select marca->>'tono' from autoventa_fichas where organization_id='${ORG_A}'`)).toBe("Cercano");
  });

  it("el gerente de A no edita ni crea la ficha de B ni la de C", () => {
    expect(como(MANAGER_A, `update autoventa_fichas set marca='{"tono":"x"}' where organization_id='${ORG_B}'`)).toBe("0 filas");
    expect(como(MANAGER_A, `insert into autoventa_fichas(organization_id) values ('${ORG_C}')`)).toBe("rls");
    expect(sql(`select marca::text from autoventa_fichas where organization_id='${ORG_B}'`)).toBe("{}");
  });

  it("el gerente de B crea la ficha con upsert la primera vez", () => {
    expect(
      como(
        MANAGER_B,
        `insert into autoventa_fichas(organization_id, pauta) values ('${ORG_B}', '{"frecuencia_max":3}')
           on conflict (organization_id) do update set pauta = excluded.pauta`,
      ),
    ).toBe("ok");
    expect(sql(`select pauta->>'frecuencia_max' from autoventa_fichas where organization_id='${ORG_B}'`)).toBe("3");
  });

  it("nadie la borra, ni el admin", () => {
    expect(como(ADMIN_A, `delete from autoventa_fichas where organization_id='${ORG_A}'`)).toBe("sin_grant");
  });

  it("updated_at se renueva en cada edición", () => {
    const out = sql(`
      update autoventa_fichas set updated_at = now() - interval '1 day' where organization_id='${ORG_A}';
      update autoventa_fichas set canales='{"instagram":"a"}' where organization_id='${ORG_A}';
      select updated_at > now() - interval '1 minute' from autoventa_fichas where organization_id='${ORG_A}';
    `);
    expect(out.split("\n").at(-1)).toBe("t");
  });
});

describe("9909: la forma", () => {
  it.each(["marca", "negocio", "canales", "contenido", "pauta"])("la sección %s solo acepta un objeto", (col) => {
    expect(() => sql(`update autoventa_fichas set ${col}='[]' where organization_id='${ORG_A}'`)).toThrow(
      new RegExp(`autoventa_fichas_${col}_objeto`),
    );
  });

  it("borrar la organización borra su ficha", () => {
    sql(`insert into autoventa_fichas(organization_id) values ('${ORG_C}'); delete from organizations where id='${ORG_C}';`);
    expect(sql(`select count(*) from autoventa_fichas where organization_id='${ORG_C}'`)).toBe("0");
  });
});

describe("9909: la reversión", () => {
  it("la reversión borra la tabla y reaplicar la migración la deja igual", () => {
    const revertir = readFileSync("supabase/fork/revertir/9909_autoventa_ficha_cliente.sql", "utf8");
    const migracion = readFileSync("supabase/migrations/20261221130000_9909_autoventa_ficha_cliente.sql", "utf8");
    sql(revertir);
    expect(sql(`select to_regclass('public.autoventa_fichas') is null`)).toBe("t");
    expect(sql(`select count(*) from pg_proc where proname='fn_autoventa_ficha_tocar'`)).toBe("0");
    sql(migracion);
    sql(migracion);
    expect(sql(`select count(*) from pg_policies where tablename='autoventa_fichas' and policyname like 'autoventa_fichas_%'`)).toBe("3");
  });
});
