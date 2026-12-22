import { describe, expect, it } from "vitest";

import {
  caminhoDoCatalogo,
  configuracaoDoCatalogoWebSchema,
  FILTROS_INICIAIS,
  filtrarUnidades,
  FORMA_DO_SLUG,
  linkDoWhatsapp,
  marcasDoEstoque,
  normalizarWhatsapp,
  precoPublico,
  precoSemCentavosZerados,
  type UnidadePublica,
} from "./catalogo-web";
import { formatCents } from "@/lib/money";

function unidade(parcial: Partial<UnidadePublica> & { id: string }): UnidadePublica {
  return {
    nome: parcial.id,
    descricao: null,
    marca: null,
    preco_cents: null,
    moeda: "ARS",
    condicion: "usado",
    modelo: null,
    version: null,
    anio: null,
    kilometros: null,
    combustible: null,
    transmision: null,
    color: null,
    fotos: [],
    ...parcial,
  };
}

describe("normalizarWhatsapp", () => {
  it("fica só com os dígitos do número como o dono escreve", () => {
    expect(normalizarWhatsapp("+54 9 351 123-4567")).toBe("5493511234567");
  });
  it("vazio é sem botão", () => {
    expect(normalizarWhatsapp("")).toBeNull();
    expect(normalizarWhatsapp("  ")).toBeNull();
    expect(normalizarWhatsapp(null)).toBeNull();
  });
  it("curto ou longo demais é recusado", () => {
    expect(normalizarWhatsapp("1234")).toBeUndefined();
    expect(normalizarWhatsapp("1234567890123456")).toBeUndefined();
  });
});

describe("configuracaoDoCatalogoWebSchema", () => {
  it("aceita e normaliza o número", () => {
    const r = configuracaoDoCatalogoWebSchema.safeParse({ habilitado: true, mostrar_precio: false, whatsapp: "+54 351 555 1234" });
    expect(r.success && r.data).toEqual({ habilitado: true, mostrar_precio: false, whatsapp: "543515551234" });
  });
  it("recusa número inválido apontando o campo", () => {
    const r = configuracaoDoCatalogoWebSchema.safeParse({ habilitado: true, mostrar_precio: true, whatsapp: "123" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["whatsapp"]);
  });
  it("recusa corpo sem a chave", () => {
    expect(configuracaoDoCatalogoWebSchema.safeParse({ whatsapp: null }).success).toBe(false);
  });
});

describe("endereço e link", () => {
  it("o caminho público leva o slug e, na ficha, o id", () => {
    expect(caminhoDoCatalogo("abba-cars")).toBe("/catalogo/abba-cars");
    expect(caminhoDoCatalogo("abba-cars", "p1")).toBe("/catalogo/abba-cars/p1");
  });
  it("o slug só aceita a forma de slugify", () => {
    expect(FORMA_DO_SLUG.test("abba-group-cars")).toBe(true);
    expect(FORMA_DO_SLUG.test("../etc")).toBe(false);
    expect(FORMA_DO_SLUG.test("Abba")).toBe(false);
  });
  it("o link do WhatsApp codifica a mensagem", () => {
    expect(linkDoWhatsapp("5493511234567", "Hola, ¿sigue?")).toBe(
      "https://wa.me/5493511234567?text=Hola%2C%20%C2%BFsigue%3F",
    );
  });
});

describe("precoPublico", () => {
  it("some quando a agência esconde o preço ou ele é zero", () => {
    expect(precoPublico(1_500_000, true)).toBe(1_500_000);
    expect(precoPublico(1_500_000, false)).toBeNull();
    expect(precoPublico(0, true)).toBeNull();
  });
});

describe("precoSemCentavosZerados", () => {
  it("tira os centavos zerados em pesos e em dólares", () => {
    expect(precoSemCentavosZerados(4_500_000_000, "ARS")).toBe(formatCents(4_500_000_000, "ARS").replace(",00", ""));
    expect(precoSemCentavosZerados(4_500_000_000, "ARS")).not.toMatch(/,00/);
    expect(precoSemCentavosZerados(5_200_000, "USD")).not.toMatch(/[.,]00$/);
    expect(precoSemCentavosZerados(5_200_000, "USD")).toContain("52");
  });
  it("mantém centavos de verdade", () => {
    expect(precoSemCentavosZerados(1_234_550, "ARS")).toBe(formatCents(1_234_550, "ARS"));
  });
});

describe("filtrarUnidades", () => {
  const hilux = unidade({ id: "hilux", nome: "Toyota Hilux SRV", marca: "Toyota", anio: 2021, kilometros: 85000, preco_cents: 3_850_000_000, moeda: "ARS" });
  const amarok = unidade({ id: "amarok", nome: "VW Amarok Highline", marca: "Volkswagen", anio: 2020, kilometros: 60000, preco_cents: 2_850_000, moeda: "USD" });
  const etios = unidade({ id: "etios", nome: "Toyota Etios", marca: "Toyota", condicion: "0km", anio: 2024, kilometros: 0, preco_cents: 2_100_000_000, moeda: "ARS" });
  const consulta = unidade({ id: "sandero", nome: "Renault Sandero", marca: "Renault", anio: 2019, kilometros: 110000 });
  const todas = [hilux, amarok, etios, consulta];
  const ids = (us: UnidadePublica[]) => us.map((u) => u.id);

  it("sem filtro devolve na ordem do servidor", () => {
    expect(ids(filtrarUnidades(todas, FILTROS_INICIAIS))).toEqual(["hilux", "amarok", "etios", "sandero"]);
  });
  it("o texto ignora acento e caixa e exige todos os termos", () => {
    expect(ids(filtrarUnidades(todas, { ...FILTROS_INICIAIS, texto: "toyota 2021" }))).toEqual(["hilux"]);
    expect(ids(filtrarUnidades([unidade({ id: "x", nome: "Peugeot 208 Allure Pack", color: "Gris Ártico" })], { ...FILTROS_INICIAIS, texto: "artico" }))).toEqual(["x"]);
  });
  it("filtra por condição e por marca", () => {
    expect(ids(filtrarUnidades(todas, { ...FILTROS_INICIAIS, condicion: "0km" }))).toEqual(["etios"]);
    expect(ids(filtrarUnidades(todas, { ...FILTROS_INICIAIS, marca: "Toyota" }))).toEqual(["hilux", "etios"]);
  });
  it("por preço: pesos antes de dólares, cada grupo ordenado, e sem preço no fim", () => {
    expect(ids(filtrarUnidades(todas, { ...FILTROS_INICIAIS, ordem: "precio_asc" }))).toEqual(["etios", "hilux", "amarok", "sandero"]);
    expect(ids(filtrarUnidades(todas, { ...FILTROS_INICIAIS, ordem: "precio_desc" }))).toEqual(["hilux", "etios", "amarok", "sandero"]);
  });
  it("por ano e por quilometragem", () => {
    expect(ids(filtrarUnidades(todas, { ...FILTROS_INICIAIS, ordem: "anio_desc" }))).toEqual(["etios", "hilux", "amarok", "sandero"]);
    expect(ids(filtrarUnidades(todas, { ...FILTROS_INICIAIS, ordem: "km_asc" }))).toEqual(["etios", "amarok", "hilux", "sandero"]);
  });
  it("as marcas do seletor saem do estoque, sem repetir", () => {
    expect(marcasDoEstoque(todas)).toEqual(["Renault", "Toyota", "Volkswagen"]);
  });
});
