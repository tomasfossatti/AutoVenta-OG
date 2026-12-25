import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { SQL_RECLAMAR } from "@/lib/autoventa/contenido/reclamo";
import { SQL_POR_PROGRAMAR, SQL_TOMAR_ENVIO, SQL_TOMAR_UNIDADES } from "@/lib/autoventa/piezas/sql";

import { countAs, sql } from "./gov-helpers";

/**
 * FORK AUTOVENTA, F4 — piezas y publicación (migration 9919), en la base de
 * verdad: quién prende la publicación, qué unidades generan pieza y qué se manda.
 */
const ORG_A = "a0709919-0000-4000-8000-000000000001";
const ORG_B = "a0709919-0000-4000-8000-000000000002";
const ADMIN_A = "a0709919-1111-4000-8000-000000000001";
const MANAGER_A = "a0709919-1111-4000-8000-000000000002";
const ADMIN_B = "a0709919-1111-4000-8000-000000000003";
const CANAL_A = "a0709919-4444-4000-8000-000000000001";
const CANAL_B = "a0709919-4444-4000-8000-000000000002";
const auto = (n: number) => `a0709919-3333-4000-8000-${String(n).padStart(12, "0")}`;
const pub = (n: number) => `a0709919-2222-4000-8000-${String(n).padStart(12, "0")}`;
const MIGRACION = "supabase/migrations/20261225190000_9919_autoventa_piezas_y_publicacion.sql";

function como(userId: string, dml: string): string {
  try {
    const out = sql(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${userId}"}', false); ${dml};`);
    return /^(UPDATE|DELETE) 0$/m.test(out) ? "0 filas" : "ok";
  } catch (err) {
    const stderr = (err as { stderr?: string }).stderr ?? "";
    if (stderr.includes("row-level security")) return "rls";
    return stderr.includes("permission denied") ? "sin_grant" : stderr;
  }
}
const cargar = (n: number, e: { fotos?: string; estado?: string; org?: string } = {}) =>
  sql(`insert into catalog_products(id,organization_id,codigo,nome,preco_cents,moeda,quantidade,fotos)
         values ('${auto(n)}','${e.org ?? ORG_A}','P${n}','Auto ${n}',100,'ARS',1,'${e.fotos ?? "{a.jpg}"}');
       insert into catalog_vehicle_details(product_id,organization_id,estado) values ('${auto(n)}','${e.org ?? ORG_A}','${e.estado ?? "disponible"}');`);
const tomar = (cuantas = 5) =>
  [...sql(`prepare t(uuid,int) as ${SQL_TOMAR_UNIDADES}; execute t('${ORG_A}',${cuantas});`).matchAll(/a0709919-3333-4000-8000-0*(\d+)\|/g)].map((x) => Number(x[1]));
const porProgramar = () =>
  [...sql(`prepare t(int) as ${SQL_POR_PROGRAMAR}; execute t(50);`).matchAll(/^a0709919-2222-4000-8000-0*(\d+)\|/gm)].map((x) => Number(x[1])).sort();

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values ('${ADMIN_A}','pieza-admin-a@invariant.test'), ('${MANAGER_A}','pieza-gerente-a@invariant.test'), ('${ADMIN_B}','pieza-admin-b@invariant.test');
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG_A}','autoventa-9919-a','A','A','America/Argentina/Buenos_Aires'), ('${ORG_B}','autoventa-9919-b','B','B','America/Argentina/Buenos_Aires');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values
      ('${ADMIN_A}','${ORG_A}','admin',now()), ('${MANAGER_A}','${ORG_A}','manager',now()), ('${ADMIN_B}','${ORG_B}','admin',now());
    insert into channel_sessions(id,organization_id,provider,zernio_account_id,status,webhook_secret_encrypted) values
      ('${CANAL_A}','${ORG_A}','zernio_social','ig-9919-a','WORKING','\\x00'), ('${CANAL_B}','${ORG_B}','zernio_social','ig-9919-b','WORKING','\\x00');
  `);
});

describe("9919: quién prende la publicación", () => {
  const prender = (org: string, canal: string) =>
    `insert into autoventa_publicacion(organization_id,publicar,channel_session_id) values ('${org}',true,'${canal}')`;

  it("nace apagada", () => {
    sql(`insert into autoventa_publicacion(organization_id) values ('${ORG_B}')`);
    expect(sql(`select publicar, borradores from autoventa_publicacion where organization_id='${ORG_B}'`)).toBe("f|t");
  });
  it("el gerente no puede, y el administrador no puede usar la cuenta de otra agencia", () => {
    expect(como(MANAGER_A, prender(ORG_A, CANAL_A))).toBe("rls");
    expect(como(ADMIN_A, prender(ORG_A, CANAL_B))).toBe("rls");
    expect(como(ADMIN_A, prender(ORG_A, CANAL_A))).toBe("ok");
    expect(como(MANAGER_A, `update autoventa_publicacion set publicar=false where organization_id='${ORG_A}'`)).toBe("0 filas");
    expect(como(ADMIN_A, `update autoventa_publicacion set channel_session_id='${CANAL_B}' where organization_id='${ORG_A}'`)).toBe("rls");
  });
  it("cada agencia ve lo suyo, y nadie toca el registro de unidades", () => {
    expect(countAs(ADMIN_A, `select count(*) from autoventa_publicacion`)).toBe(1);
    expect(como(ADMIN_B, `update autoventa_publicacion set publicar=false where organization_id='${ORG_A}'`)).toBe("0 filas");
    expect(como(ADMIN_A, `insert into autoventa_piezas_de_unidad(product_id,organization_id) values ('${auto(1)}','${ORG_A}')`)).toBe("sin_grant");
    expect(() => sql(`set role anon; select count(*) from autoventa_publicacion;`)).toThrow(/permission denied/);
    expect(() => sql(`set role anon; select count(*) from autoventa_piezas_de_unidad;`)).toThrow(/permission denied/);
  });
});

describe("9919: qué unidades hacen su pieza", () => {
  it("la disponible con foto, una sola vez; las demás, cuando lo estén", () => {
    cargar(1);
    cargar(2, { fotos: "{}" });
    cargar(3, { estado: "reservado" });
    cargar(4, { org: ORG_B });
    expect(tomar()).toEqual([1]);
    expect(tomar()).toEqual([]);
    sql(`update catalog_products set fotos='{b.jpg}' where id='${auto(2)}'; update catalog_vehicle_details set estado='disponible' where product_id='${auto(3)}'`);
    expect(tomar().sort()).toEqual([2, 3]);
    expect(countAs(ADMIN_B, `select count(*) from autoventa_piezas_de_unidad`)).toBe(0);
    expect(countAs(ADMIN_A, `select count(*) from autoventa_piezas_de_unidad`)).toBe(3);
  });

  it("la que falla se reintenta a los 5 minutos, hasta tres veces", () => {
    const poner = (min: number) =>
      sql(`update autoventa_piezas_de_unidad set estado='fallo', iniciada_en=now()-interval '${min} minutes' where product_id='${auto(1)}'`);
    poner(1);
    expect(tomar()).toEqual([]);
    poner(6);
    expect(tomar()).toEqual([1]);
    poner(6);
    expect(tomar()).toEqual([1]);
    poner(6);
    expect(tomar()).toEqual([]);
  });

  it("no pasa de 10 por día, ni toma stock viejo", () => {
    cargar(50);
    sql(`alter table catalog_products disable trigger user; alter table catalog_vehicle_details disable trigger user;
         update catalog_products set created_at=now()-interval '9 days', updated_at=now()-interval '9 days' where id='${auto(50)}';
         update catalog_vehicle_details set updated_at=now()-interval '9 days' where product_id='${auto(50)}';
         alter table catalog_products enable trigger user; alter table catalog_vehicle_details enable trigger user;`);
    for (let n = 10; n < 20; n++) cargar(n);
    const tomadas = tomar(50);
    expect(tomadas).toHaveLength(7);
    expect(tomadas).not.toContain(50);
    expect(tomar(50)).toEqual([]);
  });
});

describe("9919: qué se manda", () => {
  const crear = (n: number, e: { formato?: string; archivos?: string; cuando?: string; org?: string } = {}) =>
    sql(`insert into autoventa_publicaciones(id,organization_id,semana,prevista_para,formato,pilar,gancho,guion,copy,archivos,origen)
         values ('${pub(n)}','${e.org ?? ORG_A}','2026-12-28',now()+interval '${e.cuando ?? "2 hours"}','${e.formato ?? "post"}','P','G','G','C','${e.archivos ?? "{a.jpg}"}','unidad')`);
  const aprobar = (n: number, quien = ADMIN_A) => como(quien, `update autoventa_publicaciones set estado='aprobada' where id='${pub(n)}'`);
  const tomarEnvio = (n: number) => {
    const en = sql(`select aprobada_en::text from autoventa_publicaciones where id='${pub(n)}'`);
    return /^\d+$/m.exec(sql(`prepare t(uuid,uuid,timestamptz) as ${SQL_TOMAR_ENVIO}; execute t('${pub(n)}','${ORG_A}','${en}');`))?.[0] ?? null;
  };

  it("nada sin aprobar, sin imagen, con la fecha pasada o con la agencia apagada", () => {
    crear(1);
    crear(2);
    crear(3, { archivos: "{}" });
    crear(4, { cuando: "-1 hours" });
    crear(5, { formato: "reel" });
    crear(6, { org: ORG_B });
    for (const n of [2, 3, 4, 5]) expect(aprobar(n)).toBe("ok");
    expect(aprobar(6, ADMIN_B)).toBe("ok");
    expect(porProgramar()).toEqual([2]);
    sql(`update organizations set status='suspended' where id='${ORG_A}'`);
    expect(porProgramar()).toEqual([]);
    sql(`update organizations set status='active' where id='${ORG_A}'; update autoventa_publicacion set publicar=false where organization_id='${ORG_A}'`);
    expect(porProgramar()).toEqual([]);
    sql(`update autoventa_publicacion set publicar=true where organization_id='${ORG_A}'`);
  });

  it("una pasada la toma y la otra no; el reintento espera", () => {
    expect(tomarEnvio(2)).toBe("1");
    expect(tomarEnvio(2)).toBeNull();
    expect(porProgramar()).toEqual([]);
    sql(`update autoventa_publicaciones set envio_en=now()-interval '3 minutes' where id='${pub(2)}'`);
    expect(porProgramar()).toEqual([2]);
    expect(tomarEnvio(2)).toBe("2");
  });

  it("aprobarla de nuevo empieza la cuenta de cero", () => {
    como(MANAGER_A, `update autoventa_publicaciones set copy='Otro' where id='${pub(2)}'`);
    expect(porProgramar()).toEqual([]);
    aprobar(2);
    expect(porProgramar()).toEqual([2]);
    expect(tomarEnvio(2)).toBe("1");
  });

  it("cambiar la imagen de algo aprobado lo devuelve a borrador", () => {
    sql(`update autoventa_publicaciones set archivos='{b.jpg}' where id='${pub(2)}'`);
    expect(sql(`select estado from autoventa_publicaciones where id='${pub(2)}'`)).toBe("borrador");
  });

  it("ni un administrador escribe las columnas del envío", () => {
    for (const col of ["externo_id='x'", "archivos='{x}'", "publicada_url='https://x'", "envio_intentos=0", "origen='semana'"]) {
      expect(como(ADMIN_A, `update autoventa_publicaciones set ${col} where id='${pub(2)}'`)).toBe("sin_grant");
    }
  });

  it("los borradores de unidades no hacen creer que la semana ya está escrita", () => {
    sql(`insert into autoventa_contenido_semanas(organization_id,semana,estado) values ('${ORG_A}','2026-12-28','lista')`);
    expect(sql(`prepare r(uuid,date,text) as ${SQL_RECLAMAR}; execute r('${ORG_A}','2026-12-28','manual');`)).toMatch(/^2$/m);
  });
});

describe("9919: aplicar, repetir y revertir", () => {
  it("lo que ya estaba en el stock no genera pieza, y repetir la migración no calla lo nuevo", () => {
    sql(readFileSync("supabase/fork/revertir/9919_autoventa_piezas_y_publicacion.sql", "utf8"));
    expect(sql(`select to_regclass('public.autoventa_publicacion') is null, count(*) from information_schema.columns
                 where table_name='autoventa_publicaciones' and column_name in ('pieza','externo_id','envio_de','origen')`)).toBe("t|0");
    sql(readFileSync(MIGRACION, "utf8"));
    expect(sql(`select count(*) from autoventa_piezas_de_unidad where estado<>'previa'`)).toBe("0");
    expect(tomar(50)).toEqual([]);
    cargar(60);
    sql(readFileSync(MIGRACION, "utf8"));
    expect(tomar(50)).toEqual([60]);
  });
});
