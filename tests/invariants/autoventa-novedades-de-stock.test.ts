import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql, writeCountAs } from "./gov-helpers";

/**
 * FORK AUTOVENTA — las novedades del grupo del stock (migration 9912), en el
 * banco de verdad.
 *
 * La decisión sobre una mensaje del grupo ("aplicada" a una unidad o
 * "ignorada") es del gerente de la agencia, sobre mensaje y unidad de ella; la
 * sesión no la reescribe ni la borra, y los CHECK no dejan guardar una
 * decisión que no diga nada o un "ignorada" con valores.
 */
const ORG_A = "a0709912-0000-4000-8000-000000000001";
const ORG_B = "a0709912-0000-4000-8000-000000000002";
const MANAGER_A = "a0709912-1111-4000-8000-000000000001";
const MANAGER_B = "a0709912-1111-4000-8000-000000000002";
const AGENT_A = "a0709912-1111-4000-8000-000000000003";
const SESSION_A = "a0709912-2222-4000-8000-000000000001";
const SESSION_B = "a0709912-2222-4000-8000-000000000002";
const CONTACT_A = "a0709912-4444-4000-8000-000000000001";
const CONTACT_B = "a0709912-4444-4000-8000-000000000002";
const CONV_A = "a0709912-5555-4000-8000-000000000001";
const CONV_B = "a0709912-5555-4000-8000-000000000002";
const MSG_A1 = "a0709912-6666-4000-8000-000000000001";
const MSG_A2 = "a0709912-6666-4000-8000-000000000002";
const MSG_A3 = "a0709912-6666-4000-8000-000000000003";
const MSG_A4 = "a0709912-6666-4000-8000-000000000005";
const MSG_B1 = "a0709912-6666-4000-8000-000000000004";
const UNIDAD_A = "a0709912-7777-4000-8000-000000000001";
const UNIDAD_B = "a0709912-7777-4000-8000-000000000002";

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values
      ('${MANAGER_A}','autoventa-novedad-gerente-a@invariant.test'),
      ('${MANAGER_B}','autoventa-novedad-gerente-b@invariant.test'),
      ('${AGENT_A}','autoventa-novedad-vendedor-a@invariant.test');
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG_A}','autoventa-9912-a','Agencia A','Agencia A','America/Argentina/Buenos_Aires'),
      ('${ORG_B}','autoventa-9912-b','Agencia B','Agencia B','America/Argentina/Buenos_Aires');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values
      ('${MANAGER_A}','${ORG_A}','manager',now()),
      ('${MANAGER_B}','${ORG_B}','manager',now()),
      ('${AGENT_A}','${ORG_A}','agent',now());
    insert into channel_sessions(id,organization_id,provider,waha_session_name,status,webhook_secret_encrypted) values
      ('${SESSION_A}','${ORG_A}','waha','autoventa-9912-a','WORKING','\\x00'::bytea),
      ('${SESSION_B}','${ORG_B}','waha','autoventa-9912-b','WORKING','\\x00'::bytea);
    insert into contacts(id,organization_id,name) values
      ('${CONTACT_A}','${ORG_A}','Stock A'),
      ('${CONTACT_B}','${ORG_B}','Stock B');
    insert into conversations(id,organization_id,contact_id,channel_session_id,status,is_group) values
      ('${CONV_A}','${ORG_A}','${CONTACT_A}','${SESSION_A}','open',true),
      ('${CONV_B}','${ORG_B}','${CONTACT_B}','${SESSION_B}','open',true);
    insert into messages(id,organization_id,conversation_id,channel_session_id,contact_id,type,direction,status,sent_via,sent_at,body) values
      ('${MSG_A1}','${ORG_A}','${CONV_A}','${SESSION_A}','${CONTACT_A}','text','inbound','delivered','external_device',now(),'vendida'),
      ('${MSG_A2}','${ORG_A}','${CONV_A}','${SESSION_A}','${CONTACT_A}','text','inbound','delivered','external_device',now(),'baja a 28 mil'),
      ('${MSG_A3}','${ORG_A}','${CONV_A}','${SESSION_A}','${CONTACT_A}','text','inbound','delivered','external_device',now(),'reservada'),
      ('${MSG_A4}','${ORG_A}','${CONV_A}','${SESSION_A}','${CONTACT_A}','text','inbound','delivered','external_device',now(),'charla'),
      ('${MSG_B1}','${ORG_B}','${CONV_B}','${SESSION_B}','${CONTACT_B}','text','inbound','delivered','external_device',now(),'vendido');
    insert into catalog_products(id,organization_id,codigo,nome,preco_cents) values
      ('${UNIDAD_A}','${ORG_A}','HILUX-9912','Hilux',100),
      ('${UNIDAD_B}','${ORG_B}','GOL-9912','Gol',100);
  `);
});

describe("9912: las novedades del grupo del stock", () => {
  it("el gerente aplica a una unidad de su agencia (estado o precio) o ignora", () => {
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_novedades_de_stock(message_id,organization_id,destino,product_id,estado_nuevo) values
           ('${MSG_A1}','${ORG_A}','aplicada','${UNIDAD_A}','vendido')`,
      ),
    ).toBe(1);
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_novedades_de_stock(message_id,organization_id,destino,product_id,precio_cents,moneda) values
           ('${MSG_A2}','${ORG_A}','aplicada','${UNIDAD_A}',2800000,'USD')`,
      ),
    ).toBe(1);
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_novedades_de_stock(message_id,organization_id,destino) values ('${MSG_A4}','${ORG_A}','ignorada')`,
      ),
    ).toBe(1);
  });

  it("el vendedor no registra nada", () => {
    expect(
      writeCountAs(
        AGENT_A,
        `insert into autoventa_novedades_de_stock(message_id,organization_id,destino) values ('${MSG_A3}','${ORG_A}','ignorada')`,
      ),
    ).toBe(0);
  });

  it("no se decide sobre una mensaje ni una unidad de otra agencia", () => {
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_novedades_de_stock(message_id,organization_id,destino) values ('${MSG_B1}','${ORG_A}','ignorada')`,
      ),
    ).toBe(0);
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_novedades_de_stock(message_id,organization_id,destino,product_id,estado_nuevo) values
           ('${MSG_A3}','${ORG_A}','aplicada','${UNIDAD_B}','reservado')`,
      ),
    ).toBe(0);
  });

  it("la decisión es definitiva para la sesión: sin UPDATE ni DELETE", () => {
    const out = sql(`do $teste$
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', '{"sub":"${MANAGER_A}"}', true);
        update autoventa_novedades_de_stock set estado_nuevo='disponible' where message_id='${MSG_A1}';
        raise exception 'UPDATE del gerente fue aceptado';
      exception when insufficient_privilege then null;
      end $teste$;
      do $teste$
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', '{"sub":"${MANAGER_A}"}', true);
        delete from autoventa_novedades_de_stock where message_id='${MSG_A1}';
        raise exception 'DELETE del gerente fue aceptado';
      exception when insufficient_privilege then null;
      end $teste$;
      select estado_nuevo from autoventa_novedades_de_stock where message_id='${MSG_A1}';`);
    expect(out.split("\n").at(-1)).toBe("vendido");
  });

  it("los CHECK rechazan una decisión vacía, un ignorada con valores, la seña y el precio sin moneda", () => {
    const casos = [
      `insert into autoventa_novedades_de_stock(message_id,organization_id,destino,product_id) values ('${MSG_A3}','${ORG_A}','aplicada','${UNIDAD_A}')`,
      `insert into autoventa_novedades_de_stock(message_id,organization_id,destino,product_id) values ('${MSG_A3}','${ORG_A}','ignorada','${UNIDAD_A}')`,
      `insert into autoventa_novedades_de_stock(message_id,organization_id,destino,product_id,estado_nuevo) values ('${MSG_A3}','${ORG_A}','aplicada','${UNIDAD_A}','senado')`,
      `insert into autoventa_novedades_de_stock(message_id,organization_id,destino,product_id,precio_cents) values ('${MSG_A3}','${ORG_A}','aplicada','${UNIDAD_A}',100)`,
      `insert into autoventa_novedades_de_stock(message_id,organization_id,destino,product_id,precio_cents,moneda) values ('${MSG_A3}','${ORG_A}','aplicada','${UNIDAD_A}',0,'ARS')`,
      `insert into autoventa_novedades_de_stock(message_id,organization_id,destino) values ('${MSG_A3}','${ORG_A}','borrada')`,
    ];
    const bloques = casos
      .map(
        (c, i) => `do $teste$ begin ${c}; raise exception 'caso ${i} aceptado'; exception when check_violation then null; end $teste$;`,
      )
      .join("\n");
    const out = sql(`${bloques}\nselect 'rechazados';`);
    expect(out.split("\n").at(-1)).toBe("rechazados");
  });

  it("cada agencia ve solo sus decisiones, y anon nada", () => {
    sql(`insert into autoventa_novedades_de_stock(message_id,organization_id,destino) values ('${MSG_B1}','${ORG_B}','ignorada')`);
    expect(countAs(AGENT_A, `select count(*) from autoventa_novedades_de_stock`)).toBe(3);
    expect(countAs(MANAGER_B, `select count(*) from autoventa_novedades_de_stock`)).toBe(1);
    const out = sql(`do $teste$
      begin
        set local role anon;
        perform count(*) from autoventa_novedades_de_stock;
        raise exception 'anon leyó las novedades';
      exception when insufficient_privilege then null;
      end $teste$;
      select 'negado';`);
    expect(out.split("\n").at(-1)).toBe("negado");
  });

  it("borrar la unidad deja la decisión sin unidad; borrar la mensaje borra la decisión", () => {
    const out = sql(`
      delete from catalog_products where id='${UNIDAD_A}';
      select coalesce(product_id::text,'sin-unidad') || ':' || estado_nuevo from autoventa_novedades_de_stock where message_id='${MSG_A1}';
    `);
    expect(out.split("\n").at(-1)).toBe("sin-unidad:vendido");
    const out2 = sql(`
      delete from messages where id='${MSG_A1}';
      select count(*) from autoventa_novedades_de_stock where message_id='${MSG_A1}';
    `);
    expect(out2.split("\n").at(-1)).toBe("0");
  });
});
