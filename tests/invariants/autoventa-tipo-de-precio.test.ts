import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { sql } from "./gov-helpers";

/**
 * FORK AUTOVENTA — `catalog_vehicle_details.tipo_de_precio` (migration 9914), en la
 * base de verdad: la unidad que no dice nada queda en precio total, solo existen los
 * dos tipos, y la reversión y la migration se pueden aplicar una tras otra. El
 * aislamiento por organización de la tabla ya lo prueba `autoventa-etapa-2`.
 */
const ORG = "a0709914-0000-4000-8000-000000000001";
const PROD = "a0709914-2222-4000-8000-000000000001";
const tipo = () => sql(`select tipo_de_precio from catalog_vehicle_details where product_id='${PROD}';`).trim();

beforeAll(() => {
  sql(`
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG}','autoventa-9914','Agencia','Agencia','America/Argentina/Buenos_Aires');
    insert into catalog_products(id,organization_id,codigo,nome,preco_cents,moeda) values ('${PROD}','${ORG}','A1','Auto',100,'ARS');
    insert into catalog_vehicle_details(product_id,organization_id,condicion,estado) values ('${PROD}','${ORG}','usado','disponible');
  `);
});

describe("tipo de precio de la unidad (9914)", () => {
  it("sin decir nada, el monto es el precio total", () => {
    expect(tipo()).toContain("total");
  });

  it("acepta la entrega y rechaza cualquier otro valor", () => {
    sql(`update catalog_vehicle_details set tipo_de_precio='entrega' where product_id='${PROD}';`);
    expect(tipo()).toContain("entrega");
    expect(() => sql(`update catalog_vehicle_details set tipo_de_precio='cuota' where product_id='${PROD}';`)).toThrow();
  });

  it("reaplicar la migration conserva lo elegido; revertirla y volver deja el total", () => {
    const migration = readFileSync("supabase/migrations/20261222160000_9914_autoventa_tipo_de_precio.sql", "utf8");
    sql(migration);
    expect(tipo()).toContain("entrega");
    sql(readFileSync("supabase/fork/revertir/9914_autoventa_tipo_de_precio.sql", "utf8"));
    sql(migration);
    expect(tipo()).toContain("total");
  });
});
