import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql, writeCountAs } from "./gov-helpers";

/**
 * FORK AUTOVENTA — o grupo do estoque e as fotos já aproveitadas (migration
 * 9911), no banco de verdade.
 *
 * O grupo é escolha do gerente da agência e precisa ser dela; a marca de "foto
 * usada" só vale para mensagem e unidade da própria agência; a sessão não
 * apaga nem reescreve a marca.
 */
const ORG_A = "a0709907-0000-4000-8000-000000000001";
const ORG_B = "a0709907-0000-4000-8000-000000000002";
const MANAGER_A = "a0709907-1111-4000-8000-000000000001";
const MANAGER_B = "a0709907-1111-4000-8000-000000000002";
const AGENT_A = "a0709907-1111-4000-8000-000000000003";
const SESSION_A = "a0709907-2222-4000-8000-000000000001";
const SESSION_B = "a0709907-2222-4000-8000-000000000002";
const GRUPO_A = "a0709907-3333-4000-8000-000000000001";
const GRUPO_B = "a0709907-3333-4000-8000-000000000002";
const CONTACT_A = "a0709907-4444-4000-8000-000000000001";
const CONTACT_B = "a0709907-4444-4000-8000-000000000002";
const CONV_A = "a0709907-5555-4000-8000-000000000001";
const CONV_B = "a0709907-5555-4000-8000-000000000002";
const FOTO_A1 = "a0709907-6666-4000-8000-000000000001";
const FOTO_A2 = "a0709907-6666-4000-8000-000000000002";
const FOTO_A3 = "a0709907-6666-4000-8000-000000000003";
const FOTO_B1 = "a0709907-6666-4000-8000-000000000004";
const UNIDAD_A = "a0709907-7777-4000-8000-000000000001";
const UNIDAD_B = "a0709907-7777-4000-8000-000000000002";

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values
      ('${MANAGER_A}','autoventa-grupo-gerente-a@invariant.test'),
      ('${MANAGER_B}','autoventa-grupo-gerente-b@invariant.test'),
      ('${AGENT_A}','autoventa-grupo-vendedor-a@invariant.test');
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG_A}','autoventa-9911-a','Agencia A','Agencia A','America/Argentina/Buenos_Aires'),
      ('${ORG_B}','autoventa-9911-b','Agencia B','Agencia B','America/Argentina/Buenos_Aires');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values
      ('${MANAGER_A}','${ORG_A}','manager',now()),
      ('${MANAGER_B}','${ORG_B}','manager',now()),
      ('${AGENT_A}','${ORG_A}','agent',now());
    insert into channel_sessions(id,organization_id,provider,waha_session_name,status,webhook_secret_encrypted) values
      ('${SESSION_A}','${ORG_A}','waha','autoventa-9911-a','WORKING','\\x00'::bytea),
      ('${SESSION_B}','${ORG_B}','waha','autoventa-9911-b','WORKING','\\x00'::bytea);
    insert into contacts(id,organization_id,name) values
      ('${CONTACT_A}','${ORG_A}','Stock A'),
      ('${CONTACT_B}','${ORG_B}','Stock B');
    insert into conversations(id,organization_id,contact_id,channel_session_id,status,is_group) values
      ('${CONV_A}','${ORG_A}','${CONTACT_A}','${SESSION_A}','open',true),
      ('${CONV_B}','${ORG_B}','${CONTACT_B}','${SESSION_B}','open',true);
    insert into channel_session_groups(id,organization_id,channel_session_id,group_chat_id,subject,enabled,contact_id,conversation_id) values
      ('${GRUPO_A}','${ORG_A}','${SESSION_A}','120363000000099071@g.us','Stock A',true,'${CONTACT_A}','${CONV_A}'),
      ('${GRUPO_B}','${ORG_B}','${SESSION_B}','120363000000099072@g.us','Stock B',true,'${CONTACT_B}','${CONV_B}');
    insert into messages(id,organization_id,conversation_id,channel_session_id,contact_id,type,direction,status,sent_via,sent_at) values
      ('${FOTO_A1}','${ORG_A}','${CONV_A}','${SESSION_A}','${CONTACT_A}','image','inbound','delivered','external_device',now()),
      ('${FOTO_A2}','${ORG_A}','${CONV_A}','${SESSION_A}','${CONTACT_A}','image','inbound','delivered','external_device',now()),
      ('${FOTO_A3}','${ORG_A}','${CONV_A}','${SESSION_A}','${CONTACT_A}','image','inbound','delivered','external_device',now()),
      ('${FOTO_B1}','${ORG_B}','${CONV_B}','${SESSION_B}','${CONTACT_B}','image','inbound','delivered','external_device',now());
    insert into catalog_products(id,organization_id,codigo,nome,preco_cents) values
      ('${UNIDAD_A}','${ORG_A}','HILUX-9911','Hilux',100),
      ('${UNIDAD_B}','${ORG_B}','GOL-9911','Gol',100);
  `);
});

describe("9911: el grupo del stock", () => {
  it("solo el gerente de la agencia elige el grupo; vendedor y gerente vecino sin efecto", () => {
    const elegir = `insert into autoventa_grupo_de_stock(organization_id,channel_session_group_id) values ('${ORG_A}','${GRUPO_A}')`;
    expect(writeCountAs(AGENT_A, elegir)).toBe(0);
    expect(writeCountAs(MANAGER_B, elegir)).toBe(0);
    expect(writeCountAs(MANAGER_A, elegir)).toBe(1);
  });

  it("el gerente no apunta su agencia a un grupo de otra", () => {
    expect(
      writeCountAs(
        MANAGER_A,
        `update autoventa_grupo_de_stock set channel_session_group_id='${GRUPO_B}' where organization_id='${ORG_A}'`,
      ),
    ).toBe(0);
    expect(sql(`select channel_session_group_id from autoventa_grupo_de_stock where organization_id='${ORG_A}'`).split("\n").at(-1)).toBe(GRUPO_A);
  });

  it("'ningún grupo' es nulo, y la sesión no borra la fila", () => {
    expect(
      writeCountAs(MANAGER_A, `update autoventa_grupo_de_stock set channel_session_group_id=null where organization_id='${ORG_A}'`),
    ).toBe(1);
    const out = sql(`do $teste$
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', '{"sub":"${MANAGER_A}"}', true);
        delete from autoventa_grupo_de_stock where organization_id='${ORG_A}';
        raise exception 'DELETE del gerente fue aceptado';
      exception when insufficient_privilege then null;
      end $teste$;
      update autoventa_grupo_de_stock set channel_session_group_id='${GRUPO_A}' where organization_id='${ORG_A}';
      select count(*) from autoventa_grupo_de_stock where organization_id='${ORG_A}';`);
    expect(out.split("\n").at(-1)).toBe("1");
  });

  it("cada agencia lee solo su elección", () => {
    sql(`insert into autoventa_grupo_de_stock(organization_id,channel_session_group_id) values ('${ORG_B}','${GRUPO_B}')`);
    expect(countAs(AGENT_A, `select count(*) from autoventa_grupo_de_stock where organization_id='${ORG_A}'`)).toBe(1);
    expect(countAs(AGENT_A, `select count(*) from autoventa_grupo_de_stock where organization_id='${ORG_B}'`)).toBe(0);
  });

  it("desvincular el grupo de la conexión deja la elección en nulo", () => {
    const out = sql(`
      delete from channel_session_groups where id='${GRUPO_B}';
      select coalesce(channel_session_group_id::text,'nulo') from autoventa_grupo_de_stock where organization_id='${ORG_B}';
    `);
    expect(out.split("\n").at(-1)).toBe("nulo");
  });
});

describe("9911: las fotos ya usadas", () => {
  it("el gerente marca fotos de su agencia como cargadas con su unidad, o descartadas", () => {
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_fotos_de_stock_usadas(message_id,organization_id,destino,product_id) values
           ('${FOTO_A1}','${ORG_A}','cargada','${UNIDAD_A}')`,
      ),
    ).toBe(1);
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_fotos_de_stock_usadas(message_id,organization_id,destino) values ('${FOTO_A2}','${ORG_A}','descartada')`,
      ),
    ).toBe(1);
  });

  it("el vendedor no marca nada", () => {
    expect(
      writeCountAs(
        AGENT_A,
        `insert into autoventa_fotos_de_stock_usadas(message_id,organization_id,destino) values ('${FOTO_A3}','${ORG_A}','descartada')`,
      ),
    ).toBe(0);
  });

  it("no se marca una foto ni se cita una unidad de otra agencia", () => {
    // Foto de B declarada como de A: la política mira la organización de la mensagem.
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_fotos_de_stock_usadas(message_id,organization_id,destino) values ('${FOTO_B1}','${ORG_A}','descartada')`,
      ),
    ).toBe(0);
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_fotos_de_stock_usadas(message_id,organization_id,destino,product_id) values
           ('${FOTO_A3}','${ORG_A}','cargada','${UNIDAD_B}')`,
      ),
    ).toBe(0);
  });

  it("la marca es definitiva para la sesión: sin UPDATE ni DELETE", () => {
    const out = sql(`do $teste$
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', '{"sub":"${MANAGER_A}"}', true);
        update autoventa_fotos_de_stock_usadas set destino='cargada' where message_id='${FOTO_A2}';
        raise exception 'UPDATE del gerente fue aceptado';
      exception when insufficient_privilege then null;
      end $teste$;
      do $teste$
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', '{"sub":"${MANAGER_A}"}', true);
        delete from autoventa_fotos_de_stock_usadas where message_id='${FOTO_A2}';
        raise exception 'DELETE del gerente fue aceptado';
      exception when insufficient_privilege then null;
      end $teste$;
      select destino from autoventa_fotos_de_stock_usadas where message_id='${FOTO_A2}';`);
    expect(out.split("\n").at(-1)).toBe("descartada");
  });

  it("descartada con unidad o destino fuera del vocabulario: el CHECK lo rechaza", () => {
    const out = sql(`do $teste$
      begin
        insert into autoventa_fotos_de_stock_usadas(message_id,organization_id,destino,product_id) values
          ('${FOTO_A3}','${ORG_A}','descartada','${UNIDAD_A}');
        raise exception 'descartada con unidad fue aceptada';
      exception when check_violation then null;
      end $teste$;
      do $teste$
      begin
        insert into autoventa_fotos_de_stock_usadas(message_id,organization_id,destino) values ('${FOTO_A3}','${ORG_A}','vendida');
        raise exception 'destino inventado fue aceptado';
      exception when check_violation then null;
      end $teste$;
      select 'rechazados';`);
    expect(out.split("\n").at(-1)).toBe("rechazados");
  });

  it("cada agencia ve solo sus marcas, y anon nada", () => {
    sql(`insert into autoventa_fotos_de_stock_usadas(message_id,organization_id,destino) values ('${FOTO_B1}','${ORG_B}','descartada')`);
    expect(countAs(AGENT_A, `select count(*) from autoventa_fotos_de_stock_usadas`)).toBe(2);
    expect(countAs(MANAGER_B, `select count(*) from autoventa_fotos_de_stock_usadas`)).toBe(1);
    const out = sql(`do $teste$
      begin
        set local role anon;
        perform count(*) from autoventa_fotos_de_stock_usadas;
        raise exception 'anon leyó las marcas';
      exception when insufficient_privilege then null;
      end $teste$;
      select 'negado';`);
    expect(out.split("\n").at(-1)).toBe("negado");
  });

  it("borrar la unidad deja la marca sin unidad; borrar la mensagem borra la marca", () => {
    const out = sql(`
      delete from catalog_products where id='${UNIDAD_A}';
      select coalesce(product_id::text,'sin-unidad') from autoventa_fotos_de_stock_usadas where message_id='${FOTO_A1}';
    `);
    expect(out.split("\n").at(-1)).toBe("sin-unidad");
    const out2 = sql(`
      delete from messages where id='${FOTO_A1}';
      select count(*) from autoventa_fotos_de_stock_usadas where message_id='${FOTO_A1}';
    `);
    expect(out2.split("\n").at(-1)).toBe("0");
  });
});
