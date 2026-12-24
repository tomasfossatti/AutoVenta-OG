import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql } from "./gov-helpers";

/**
 * FORK AUTOVENTA — el usuario y la clave de cada agencia en la financiera
 * (migration 9917): ni el administrador de la propia agencia los lee con su sesión.
 */
const ORG = "a0709917-0000-4000-8000-000000000001";
const ADMIN = "a0709917-1111-4000-8000-000000000001";
const TABLA = "autoventa_financieras";

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values ('${ADMIN}','financiera-admin@invariant.test');
    insert into organizations(id,slug,legal_name,display_name) values ('${ORG}','autoventa-9917','Agencia','Agencia');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values ('${ADMIN}','${ORG}','admin',now());
    insert into ${TABLA}(organization_id,credenciales_encrypted,credenciales_iv,credenciales_tag) values ('${ORG}','\\x01','\\x02','\\x03');
  `);
});

describe("9917: las credenciales de la financiera son solo del servidor", () => {
  it("anon y authenticated no tienen ningún privilegio; service_role sí", () => {
    const privilegios = (papel: string) =>
      sql(`select coalesce(string_agg(distinct privilege_type, ',' order by privilege_type),'NINGUNO') from information_schema.role_table_grants
            where table_schema='public' and table_name='${TABLA}' and grantee='${papel}';`).trim();
    expect(privilegios("anon")).toBe("NINGUNO");
    expect(privilegios("authenticated")).toBe("NINGUNO");
    for (const p of ["SELECT", "INSERT", "UPDATE", "DELETE"]) expect(privilegios("service_role")).toContain(p);
  });

  it("ni el administrador de la agencia la lee con su sesión", () => {
    expect(() => countAs(ADMIN, `select count(*) from ${TABLA};`)).toThrow(/permission denied/);
    expect(() => sql(`set role anon; select count(*) from ${TABLA};`)).toThrow(/permission denied/);
  });

  it("RLS prendida, sin policies de lectura", () => {
    expect(sql(`select relrowsecurity from pg_class where oid='public.${TABLA}'::regclass;`).trim()).toBe("t");
    expect(sql(`select count(*) from pg_policies where tablename='${TABLA}' and permissive='PERMISSIVE';`).trim()).toBe("0");
  });

  it("nace apagada, solo acepta errores conocidos y la migration se reaplica y revierte", () => {
    expect(sql(`select activa from ${TABLA} where organization_id='${ORG}';`).trim()).toBe("f");
    expect(() => sql(`update ${TABLA} set ultimo_error='<html>' where organization_id='${ORG}';`)).toThrow(/error_check/);
    const migration = readFileSync("supabase/migrations/20261224140000_9917_autoventa_financiera.sql", "utf8");
    sql(migration);
    sql(`begin; ${readFileSync("supabase/fork/revertir/9917_autoventa_financiera.sql", "utf8")} ${migration} rollback;`);
    expect(sql(`select count(*) from ${TABLA} where organization_id='${ORG}';`).trim()).toBe("1");
  });
});
