import { describe, expect, it } from "vitest";

import { caminhoInterno, enderecoDoCatalogo, slugDoHost } from "./dominio-do-catalogo";

const LIGADO = { dominio: "autoventacrm.com", appUrl: "https://autoventacrm.com" };
const DESLIGADO = { ...LIGADO, dominio: "" };
const ID = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";

describe("slugDoHost", () => {
  it.each([
    ["abba-group-cars.autoventacrm.com", "abba-group-cars"],
    ["ABBA-group-cars.AutoVentaCRM.com:443", "abba-group-cars"],
  ])("%s é da agência %s", (host, slug) => {
    expect(slugDoHost(host, LIGADO)).toBe(slug);
  });

  it.each([
    "autoventacrm.com",
    "www.autoventacrm.com",
    "admin.autoventacrm.com",
    "a.b.autoventacrm.com",
    "abba-.autoventacrm.com",
    "-abba.autoventacrm.com",
    "abba.autoventacrm.com.evil.com",
    "abbaautoventacrm.com",
    ".autoventacrm.com",
    "",
    null,
  ])("%s não é de agência", (host) => {
    expect(slugDoHost(host, LIGADO)).toBeNull();
  });

  it("sem domínio configurado, nenhum host é de agência", () => {
    expect(slugDoHost("abba-group-cars.autoventacrm.com", DESLIGADO)).toBeNull();
    expect(slugDoHost("abba-group-cars.autoventacrm.com", { ...LIGADO, dominio: undefined })).toBeNull();
  });

  it("o host do próprio app nunca é de agência, mesmo sendo subdomínio", () => {
    expect(slugDoHost("crm.agencia.com", { dominio: "agencia.com", appUrl: "https://crm.agencia.com" })).toBeNull();
  });
});

describe("enderecoDoCatalogo", () => {
  it("põe o nome da agência primeiro", () => {
    expect(enderecoDoCatalogo("abba-group-cars", LIGADO)).toBe("https://abba-group-cars.autoventacrm.com/");
    expect(enderecoDoCatalogo("abba-group-cars", LIGADO, ID)).toBe(`https://abba-group-cars.autoventacrm.com/${ID}`);
  });

  it("mantém protocolo e porta do app", () => {
    expect(enderecoDoCatalogo("abba", { dominio: "localhost", appUrl: "http://localhost:3000" })).toBe(
      "http://abba.localhost:3000/",
    );
  });

  it("desligado, ou com slug que não serve de subdomínio, fica no caminho", () => {
    expect(enderecoDoCatalogo("abba", DESLIGADO, ID)).toBe(`https://autoventacrm.com/catalogo/abba/${ID}`);
    expect(enderecoDoCatalogo("www", LIGADO)).toBe("https://autoventacrm.com/catalogo/www");
    expect(enderecoDoCatalogo("abba-", LIGADO)).toBe("https://autoventacrm.com/catalogo/abba-");
  });
});

describe("caminhoInterno", () => {
  const host = "abba.autoventacrm.com";
  it.each([
    ["/", "/catalogo/abba"],
    [`/${ID}`, `/catalogo/abba/${ID}`],
    ["/catalogo/abba", "/catalogo/abba"],
    [`/catalogo/abba/${ID}`, `/catalogo/abba/${ID}`],
  ])("%s leva a %s", (de, para) => {
    expect(caminhoInterno(host, de, LIGADO)).toBe(para);
  });

  it.each(["/login", "/app/inbox", "/admin", "/api/v1/contacts", "/api/v1/health", "/catalogo/outra", `/catalogo/outra/${ID}`])(
    "%s não atende no host da agência",
    (de) => {
      expect(caminhoInterno(host, de, LIGADO)).toBe("/catalogo/abba/nao-encontrado");
    },
  );

  it("no domínio do app não desvia nada", () => {
    expect(caminhoInterno("autoventacrm.com", "/app/inbox", LIGADO)).toBeNull();
    expect(caminhoInterno(host, "/", DESLIGADO)).toBeNull();
  });
});
