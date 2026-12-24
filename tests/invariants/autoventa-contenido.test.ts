import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { SQL_RECLAMAR } from "@/lib/autoventa/contenido/reclamo";

import { countAs, sql } from "./gov-helpers";

/**
 * FORK AUTOVENTA, F3 — el calendario de contenido (migration 9913), en la base
 * de verdad: aislamiento entre agencias, quién edita, quién aprueba, y que
 * editar lo aprobado lo devuelva a borrador.
 */
const ORG_A = "a0709913-0000-4000-8000-000000000001";
const ORG_B = "a0709913-0000-4000-8000-000000000002";
const ADMIN_A = "a0709913-1111-4000-8000-000000000001";
const MANAGER_A = "a0709913-1111-4000-8000-000000000002";
const AGENT_A = "a0709913-1111-4000-8000-000000000003";
const VIEWER_A = "a0709913-1111-4000-8000-000000000004";
const ADMIN_B = "a0709913-1111-4000-8000-000000000005";
const PUB_A = "a0709913-2222-4000-8000-000000000001";
const PUB_B = "a0709913-2222-4000-8000-000000000002";
const AUTO_A = "a0709913-3333-4000-8000-000000000001";
const AUTO_B = "a0709913-3333-4000-8000-000000000002";
const LUNES = "2026-12-28";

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
    return /autoventa_publicacion_\w+/.exec(stderr)?.[0] ?? stderr;
  }
}
const estado = (id = PUB_A) => sql(`select estado from autoventa_publicaciones where id='${id}'`);
const pasar = (user: string, e: string, id = PUB_A) => como(user, `update autoventa_publicaciones set estado='${e}' where id='${id}'`);
const insertar = (org: string, id: string, auto: string) =>
  `insert into autoventa_publicaciones(id,organization_id,semana,prevista_para,formato,pilar,gancho,guion,copy,product_id)
   values ('${id}','${org}','${LUNES}','2026-12-28T22:00Z','reel','Pilar','Gancho','Guion','Copy','${auto}')`;

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values
      ('${ADMIN_A}','cont-admin-a@invariant.test'), ('${MANAGER_A}','cont-gerente-a@invariant.test'),
      ('${AGENT_A}','cont-vendedor-a@invariant.test'), ('${VIEWER_A}','cont-lector-a@invariant.test'),
      ('${ADMIN_B}','cont-admin-b@invariant.test');
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG_A}','autoventa-9913-a','Agencia A','Agencia A','America/Argentina/Buenos_Aires'),
      ('${ORG_B}','autoventa-9913-b','Agencia B','Agencia B','America/Argentina/Buenos_Aires');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values
      ('${ADMIN_A}','${ORG_A}','admin',now()), ('${MANAGER_A}','${ORG_A}','manager',now()),
      ('${AGENT_A}','${ORG_A}','agent',now()), ('${VIEWER_A}','${ORG_A}','viewer',now()),
      ('${ADMIN_B}','${ORG_B}','admin',now());
    insert into catalog_products(id,organization_id,codigo,nome,preco_cents,moeda) values
      ('${AUTO_A}','${ORG_A}','A1','Auto A',100,'ARS'), ('${AUTO_B}','${ORG_B}','B1','Auto B',100,'ARS');
    insert into autoventa_contenido_semanas(organization_id,semana,estado) values
      ('${ORG_A}','${LUNES}','lista'), ('${ORG_B}','${LUNES}','lista');
    ${insertar(ORG_A, PUB_A, AUTO_A)};
    ${insertar(ORG_B, PUB_B, AUTO_B)};
  `);
});

describe("9913: aislamiento", () => {
  it.each([ADMIN_A, MANAGER_A, AGENT_A, VIEWER_A])("el miembro %s ve lo de su agencia y nada de la otra", (user) => {
    for (const tabla of ["autoventa_publicaciones", "autoventa_contenido_semanas"]) {
      expect(countAs(user, `select count(*) from ${tabla} where organization_id='${ORG_A}'`)).toBe(1);
      expect(countAs(user, `select count(*) from ${tabla} where organization_id='${ORG_B}'`)).toBe(0);
    }
  });

  it("anon no ve nada", () => {
    expect(() => sql(`set role anon; select count(*) from autoventa_publicaciones;`)).toThrow(/permission denied/);
    expect(() => sql(`set role anon; select count(*) from autoventa_contenido_semanas;`)).toThrow(/permission denied/);
  });

  it("ni el administrador de A toca lo de B", () => {
    expect(como(ADMIN_A, `update autoventa_publicaciones set guion='x' where id='${PUB_B}'`)).toBe("0 filas");
    expect(pasar(ADMIN_A, "aprobada", PUB_B)).toBe("0 filas");
  });

  it("nadie crea, borra ni toca la generación desde una sesión", () => {
    expect(como(ADMIN_A, insertar(ORG_A, "a0709913-2222-4000-8000-000000000009", AUTO_A))).toBe("sin_grant");
    expect(como(ADMIN_A, `delete from autoventa_publicaciones where id='${PUB_A}'`)).toBe("sin_grant");
    expect(como(ADMIN_A, `update autoventa_publicaciones set aprobada_por='${ADMIN_A}' where id='${PUB_A}'`)).toBe("sin_grant");
    expect(como(ADMIN_A, `update autoventa_contenido_semanas set estado='fallo' where organization_id='${ORG_A}'`)).toBe("sin_grant");
  });

  it("la unidad tiene que ser de la misma agencia", () => {
    expect(() => sql(insertar(ORG_A, "a0709913-2222-4000-8000-000000000009", AUTO_B))).toThrow(/autoventa_publicaciones_unidad_fk/);
  });
});

describe("9913: quién edita y quién aprueba", () => {
  it.each([AGENT_A, VIEWER_A])("el miembro %s no edita", (user) => {
    expect(como(user, `update autoventa_publicaciones set guion='x' where id='${PUB_A}'`)).toBe("0 filas");
  });

  it("el gerente edita, pero no aprueba", () => {
    expect(como(MANAGER_A, `update autoventa_publicaciones set guion='Del gerente' where id='${PUB_A}'`)).toBe("ok");
    expect(pasar(MANAGER_A, "aprobada")).toBe("autoventa_publicacion_aprueba_admin");
    expect(estado()).toBe("borrador");
  });

  it("el servidor tampoco aprueba: hace falta una persona", () => {
    expect(() => sql(`update autoventa_publicaciones set estado='aprobada' where id='${PUB_A}'`)).toThrow(/aprueba_admin/);
  });

  it("el administrador aprueba y queda quién y cuándo", () => {
    expect(pasar(ADMIN_A, "aprobada")).toBe("ok");
    expect(sql(`select estado, aprobada_por, aprobada_en is not null from autoventa_publicaciones where id='${PUB_A}'`)).toBe(
      `aprobada|${ADMIN_A}|t`,
    );
  });

  it("editar lo aprobado lo devuelve a borrador, aunque edite el servidor", () => {
    expect(como(MANAGER_A, `update autoventa_publicaciones set copy='Otro' where id='${PUB_A}'`)).toBe("ok");
    expect(sql(`select estado, aprobada_por is null, aprobada_en is null from autoventa_publicaciones where id='${PUB_A}'`)).toBe("borrador|t|t");
    pasar(ADMIN_A, "aprobada");
    sql(`update autoventa_publicaciones set guion='Otra versión' where id='${PUB_A}'`);
    expect(estado()).toBe("borrador");
  });

  it("una sesión no programa ni publica; el servidor, solo lo aprobado", () => {
    expect(pasar(ADMIN_A, "programada")).toBe("autoventa_publicacion_estado_invalido");
    expect(() => sql(`update autoventa_publicaciones set estado='publicada' where id='${PUB_A}'`)).toThrow(/estado_invalido/);
    pasar(ADMIN_A, "aprobada");
    sql(`update autoventa_publicaciones set estado='programada' where id='${PUB_A}'`);
    expect(estado()).toBe("programada");
    expect(como(ADMIN_A, `update autoventa_publicaciones set guion='tarde' where id='${PUB_A}'`)).toBe("autoventa_publicacion_ya_programada");
    expect(pasar(ADMIN_A, "borrador")).toBe("autoventa_publicacion_ya_programada");
  });

  it("borrar la unidad del stock no borra la publicación", () => {
    sql(`delete from catalog_products where id='${AUTO_B}'`);
    expect(sql(`select product_id is null from autoventa_publicaciones where id='${PUB_B}'`)).toBe("t");
  });
});

describe("9913: la semana y la reversión", () => {
  it("hay una sola fila por semana, y la semana empieza un lunes", () => {
    expect(() => sql(`insert into autoventa_contenido_semanas(organization_id,semana) values ('${ORG_A}','${LUNES}')`)).toThrow(/duplicate key/);
    expect(() => sql(`insert into autoventa_contenido_semanas(organization_id,semana) values ('${ORG_A}','2026-12-29')`)).toThrow(/_lunes/);
  });

  describe("quién genera", () => {
    const S = "2027-01-04";
    const reclamar = (origen: "manual" | "cron") =>
      /^\d+$/m.exec(sql(`prepare r(uuid, date, text) as ${SQL_RECLAMAR}; execute r('${ORG_A}','${S}','${origen}');`))?.[0] ?? null;
    const poner = (cambios: string) =>
      sql(`update autoventa_contenido_semanas set ${cambios} where organization_id='${ORG_A}' and semana='${S}'`);

    it("el primero gana y el segundo no genera", () => {
      expect(reclamar("cron")).toBe("1");
      expect(reclamar("manual")).toBeNull();
      expect(reclamar("cron")).toBeNull();
    });

    it("una generación colgada se puede retomar a los 10 minutos", () => {
      poner("iniciada_en = now() - interval '11 minutes'");
      expect(reclamar("cron")).toBe("2");
    });

    it("el cron se rinde al segundo intento; el botón puede seguir", () => {
      poner("estado = 'fallo'");
      expect(reclamar("cron")).toBeNull();
      expect(reclamar("manual")).toBe("3");
    });

    it("la semana lista no se pisa, salvo que se haya descartado todo", () => {
      poner("estado = 'lista'");
      sql(insertar(ORG_A, "a0709913-2222-4000-8000-000000000003", AUTO_A).replaceAll(LUNES, S));
      expect(reclamar("manual")).toBeNull();
      sql(`update autoventa_publicaciones set estado='descartada' where id='a0709913-2222-4000-8000-000000000003'`);
      expect(reclamar("cron")).toBeNull();
      expect(reclamar("manual")).toBe("4");
    });
  });

  it("la reversión borra todo y reaplicar la migración la deja igual", () => {
    const revertir = readFileSync("supabase/fork/revertir/9913_autoventa_publicaciones.sql", "utf8");
    const migracion = readFileSync("supabase/migrations/20261222150000_9913_autoventa_publicaciones.sql", "utf8");
    sql(revertir);
    expect(sql(`select to_regclass('public.autoventa_publicaciones') is null and to_regclass('public.autoventa_contenido_semanas') is null`)).toBe("t");
    expect(sql(`select count(*) from pg_proc where proname='fn_autoventa_publicacion_reglas'`)).toBe("0");
    sql(migracion);
    sql(migracion);
    // La 9918 suma columnas a la tabla que se acaba de rehacer: los demás archivos corren sobre esta misma base.
    sql(readFileSync("supabase/migrations/20261224150000_9918_autoventa_piezas_y_publicacion.sql", "utf8"));
    expect(sql(`select count(*) from pg_policies where tablename='autoventa_publicaciones' and policyname like 'autoventa_%'`)).toBe("2");
  });
});
