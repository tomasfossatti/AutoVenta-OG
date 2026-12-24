import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql, writeCountAs } from "./gov-helpers";

/**
 * FORK AUTOVENTA — la cola del Marketplace (migration 9918), en la base de verdad:
 * cada agencia lee la suya, nadie la escribe con su sesión, hay una sola
 * publicación viva por unidad y borrar la unidad no borra lo publicado.
 */
const ORG_A = "a0709918-0000-4000-8000-000000000001";
const ORG_B = "a0709918-0000-4000-8000-000000000002";
const AGENT_A = "a0709918-1111-4000-8000-000000000001";
const ADMIN_B = "a0709918-1111-4000-8000-000000000002";
const AUTO_A = "a0709918-2222-4000-8000-000000000001";
const AUTO_B = "a0709918-2222-4000-8000-000000000002";

const insertar = (org: string, auto: string) =>
  `insert into autoventa_marketplace(organization_id,product_id,unidad)
   values ('${org}','${auto}','Auto')`;
const cuantas = (org: string) => sql(`select count(*) from autoventa_marketplace where organization_id='${org}';`);

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values
      ('${AGENT_A}','market-vendedor-a@invariant.test'), ('${ADMIN_B}','market-admin-b@invariant.test');
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG_A}','autoventa-9918-a','Agencia A','Agencia A','America/Argentina/Buenos_Aires'),
      ('${ORG_B}','autoventa-9918-b','Agencia B','Agencia B','America/Argentina/Buenos_Aires');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values
      ('${AGENT_A}','${ORG_A}','agent',now()), ('${ADMIN_B}','${ORG_B}','admin',now());
    insert into catalog_products(id,organization_id,codigo,nome,preco_cents,moeda) values
      ('${AUTO_A}','${ORG_A}','A1','Auto A',100,'ARS'), ('${AUTO_B}','${ORG_B}','B1','Auto B',100,'ARS');
    insert into catalog_vehicle_details(product_id,organization_id,condicion,estado) values
      ('${AUTO_A}','${ORG_A}','usado','disponible'), ('${AUTO_B}','${ORG_B}','usado','disponible');
    ${insertar(ORG_A, AUTO_A)}; ${insertar(ORG_B, AUTO_B)};
  `);
});

describe("9918: la cola del Marketplace es de cada agencia", () => {
  it("cada una lee la suya y ninguna ajena", () => {
    for (const [usuario, propia, ajena] of [[AGENT_A, ORG_A, ORG_B], [ADMIN_B, ORG_B, ORG_A]] as const) {
      expect(countAs(usuario, `select count(*) from autoventa_marketplace where organization_id='${propia}';`)).toBe(1);
      expect(countAs(usuario, `select count(*) from autoventa_marketplace where organization_id='${ajena}';`)).toBe(0);
    }
    expect(() => sql(`set role anon; select count(*) from autoventa_marketplace;`)).toThrow();
  });

  it("nadie la escribe ni la cambia con su sesión", () => {
    for (const dml of [insertar(ORG_A, AUTO_A), `update autoventa_marketplace set estado='dada_de_baja'`, `delete from autoventa_marketplace`]) {
      expect(() => writeCountAs(AGENT_A, dml)).toThrow(/permission denied/);
    }
  });

  it("ni el servidor la cuelga de la unidad de otra agencia", () => {
    expect(() => sql(`${insertar(ORG_A, AUTO_B)};`)).toThrow(/unidad_fk/);
  });

  it("una sola viva por unidad; dada de baja, se puede volver a publicar", () => {
    expect(() => sql(`${insertar(ORG_A, AUTO_A)};`)).toThrow(/una_viva/);
    sql(`begin;
      update autoventa_marketplace set estado='dada_de_baja' where product_id='${AUTO_A}';
      ${insertar(ORG_A, AUTO_A)};
      rollback;`);
    expect(cuantas(ORG_A)).toBe("1");
  });

  it("publicada exige perfil y fecha, y el link es de Facebook", () => {
    const poner = (set: string) => () => sql(`begin; update autoventa_marketplace set ${set} where product_id='${AUTO_A}'; rollback;`);
    expect(poner("estado='publicada'")).toThrow(/registro_check/);
    expect(poner("estado='publicada', perfil='Vendedor', publicada_en=now()")).not.toThrow();
    expect(poner("link='https://www.facebook.com/marketplace/item/1/'")).not.toThrow();
    for (const malo of ["https://facebook.com.ejemplo.test/x", "http://www.facebook.com/x", "https://ejemplo.test/facebook.com/"]) {
      expect(poner(`link='${malo}'`)).toThrow(/link_check/);
    }
  });

  it("la carrocería solo acepta los tipos conocidos", () => {
    const poner = (v: string) => () => sql(`begin; update catalog_vehicle_details set carroceria='${v}' where product_id='${AUTO_A}'; rollback;`);
    expect(poner("suv")).not.toThrow();
    expect(poner("nave")).toThrow(/carroceria_check/);
  });

  it("borrar la unidad del stock deja lo publicado, con su nombre, para poder darlo de baja", () => {
    expect(
      sql(`begin; delete from catalog_products where id='${AUTO_A}';
           select unidad || '|' || coalesce(product_id::text,'sin') || '|' || organization_id from autoventa_marketplace where organization_id='${ORG_A}'; rollback;`),
    ).toContain(`Auto|sin|${ORG_A}`);
  });

  it("reaplicar y revertir la migration no pierde nada", () => {
    const migration = readFileSync("supabase/migrations/20261224180000_9918_autoventa_marketplace.sql", "utf8");
    sql(migration);
    sql(`begin; ${readFileSync("supabase/fork/revertir/9918_autoventa_marketplace.sql", "utf8")} ${migration} rollback;`);
    expect(cuantas(ORG_A)).toBe("1");
  });
});
