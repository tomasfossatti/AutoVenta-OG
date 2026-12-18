import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql, writeCountAs } from "./gov-helpers";

/**
 * FORK AUTOVENTA — o catálogo web (migration 9906), no banco de verdade.
 *
 * A chave de publicar é da agência: só o gerente dela liga ou desliga, o
 * vendedor só lê, e nenhuma agência enxerga nem mexe na chave da vizinha.
 */
const ORG_A = "a0709906-0000-4000-8000-000000000001";
const ORG_B = "a0709906-0000-4000-8000-000000000002";
const MANAGER_A = "a0709906-1111-4000-8000-000000000001";
const MANAGER_B = "a0709906-1111-4000-8000-000000000002";
const AGENT_A = "a0709906-1111-4000-8000-000000000003";

beforeAll(() => {
  sql(`
    insert into auth.users(id,email) values
      ('${MANAGER_A}','autoventa-web-gerente-a@invariant.test'),
      ('${MANAGER_B}','autoventa-web-gerente-b@invariant.test'),
      ('${AGENT_A}','autoventa-web-vendedor-a@invariant.test');
    insert into organizations(id,slug,legal_name,display_name,timezone) values
      ('${ORG_A}','autoventa-9906-a','Agencia A','Agencia A','America/Argentina/Buenos_Aires'),
      ('${ORG_B}','autoventa-9906-b','Agencia B','Agencia B','America/Argentina/Buenos_Aires');
    insert into user_organizations(user_id,organization_id,role,accepted_at) values
      ('${MANAGER_A}','${ORG_A}','manager',now()),
      ('${MANAGER_B}','${ORG_B}','manager',now()),
      ('${AGENT_A}','${ORG_A}','agent',now());
    insert into autoventa_catalogo_web(organization_id,habilitado,whatsapp) values
      ('${ORG_B}',true,'5493511234567');
  `);
});

describe("9906: a chave do catálogo web", () => {
  it("nasce desligada e mostrando preço", () => {
    const out = sql(`
      insert into autoventa_catalogo_web(organization_id) values ('${ORG_A}');
      select habilitado || '|' || mostrar_precio || '|' || coalesce(whatsapp,'-')
        from autoventa_catalogo_web where organization_id='${ORG_A}';
    `);
    expect(out.split("\n").at(-1)).toBe("false|true|-");
  });

  it.each([[MANAGER_A, ORG_A, ORG_B], [MANAGER_B, ORG_B, ORG_A], [AGENT_A, ORG_A, ORG_B]])(
    "membro %s lê a chave da própria agência e nenhuma da outra",
    (user, propria, outra) => {
      expect(countAs(user, `select count(*) from autoventa_catalogo_web where organization_id='${propria}'`)).toBe(1);
      expect(countAs(user, `select count(*) from autoventa_catalogo_web where organization_id='${outra}'`)).toBe(0);
    },
  );

  it("só o gerente da agência liga a chave; vendedor e gerente vizinho sem efeito", () => {
    const ligar = `update autoventa_catalogo_web set habilitado=true where organization_id='${ORG_A}'`;
    expect(writeCountAs(AGENT_A, ligar)).toBe(0);
    expect(writeCountAs(MANAGER_B, ligar)).toBe(0);
    expect(writeCountAs(MANAGER_A, ligar)).toBe(1);
  });

  it("gerente não cria a chave de outra agência", () => {
    // A linha de B já existe; o que se mede é a RLS do INSERT, então usamos uma
    // organização sem linha.
    sql(`
      insert into organizations(id,slug,legal_name,display_name) values
        ('a0709906-0000-4000-8000-000000000003','autoventa-9906-c','Agencia C','Agencia C');
    `);
    expect(
      writeCountAs(
        MANAGER_A,
        `insert into autoventa_catalogo_web(organization_id,habilitado) values ('a0709906-0000-4000-8000-000000000003',true)`,
      ),
    ).toBe(0);
  });

  it("ninguém da sessão apaga a chave (desligar é habilitado=false)", () => {
    const out = sql(`do $teste$
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', '{"sub":"${MANAGER_A}"}', true);
        delete from autoventa_catalogo_web where organization_id='${ORG_A}';
        raise exception 'DELETE do gerente foi aceito';
      exception when insufficient_privilege then null;
      end $teste$;
      select count(*) from autoventa_catalogo_web where organization_id='${ORG_A}';`);
    expect(out.split("\n").at(-1)).toBe("1");
  });

  it("número com letras, símbolo ou curto demais é recusado pelo CHECK", () => {
    const out = sql(`do $teste$
      begin
        update autoventa_catalogo_web set whatsapp='+54 9 351 123' where organization_id='${ORG_A}';
        raise exception 'número com símbolos foi aceito';
      exception when check_violation then null;
      end $teste$;
      do $teste$
      begin
        update autoventa_catalogo_web set whatsapp='1234' where organization_id='${ORG_A}';
        raise exception 'número curto foi aceito';
      exception when check_violation then null;
      end $teste$;
      select 'recusados';`);
    expect(out.split("\n").at(-1)).toBe("recusados");
  });

  it("anon não lê nada", () => {
    const out = sql(`do $teste$
      begin
        set local role anon;
        perform count(*) from autoventa_catalogo_web;
        raise exception 'anon leu a chave';
      exception when insufficient_privilege then null;
      end $teste$;
      select 'negado';`);
    expect(out.split("\n").at(-1)).toBe("negado");
  });

  it("apagar a organização apaga a chave", () => {
    const out = sql(`
      insert into autoventa_catalogo_web(organization_id) values ('a0709906-0000-4000-8000-000000000003');
      delete from organizations where id='a0709906-0000-4000-8000-000000000003';
      select count(*) from autoventa_catalogo_web where organization_id='a0709906-0000-4000-8000-000000000003';
    `);
    expect(out.split("\n").at(-1)).toBe("0");
  });
});
