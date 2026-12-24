import { describe, expect, it } from "vitest";

import {
  argumentosDaDescricao,
  caminhoDoCatalogo,
  chegouHaPouco,
  configuracaoDoCatalogoWebSchema,
  FILTROS_INICIAIS,
  filtrarUnidades,
  FORMA_DO_SLUG,
  linkDoWhatsapp,
  marcasDoEstoque,
  normalizarWhatsapp,
  precoPublico,
  precoSemCentavosZerados,
  unidadesParecidas,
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
    tipo_de_precio: "total",
    condicion: "usado",
    modelo: null,
    version: null,
    anio: null,
    kilometros: null,
    combustible: null,
    transmision: null,
    color: null,
    fotos: [],
    total_de_fotos: 0,
    recem_chegada: false,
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

describe("chegouHaPouco", () => {
  const agora = Date.parse("2026-12-22T12:00:00Z");
  it("vale até o 14º dia, e uma data no futuro não conta", () => {
    expect(chegouHaPouco("2026-12-10T12:00:00Z", agora)).toBe(true);
    expect(chegouHaPouco("2026-12-08T12:00:00Z", agora)).toBe(false);
    expect(chegouHaPouco("2026-12-23T12:00:00Z", agora)).toBe(false);
  });
});

describe("argumentosDaDescricao", () => {
  it("destaca só o que a descrição diz, sem depender de acento", () => {
    expect(argumentosDaDescricao("Único dueño, service oficial al día. Cubiertas nuevas.")).toEqual([
      "Único dono",
      "Revisões na oficina oficial",
      "Pneus novos",
    ]);
    expect(argumentosDaDescricao("Service oficial. Service al día.")).toEqual(["Revisões na oficina oficial"]);
    expect(argumentosDaDescricao("Muy lindo auto, lista para transferir")).toEqual(["Pronto para transferir"]);
  });
  it("não destaca o que a descrição nega", () => {
    expect(argumentosDaDescricao("No es único dueño, sin techo corredizo.")).toEqual([]);
    expect(argumentosDaDescricao("No tiene detalles. Único dueño.")).toEqual(["Único dono"]);
  });
  it("sem descrição não há etiqueta", () => {
    expect(argumentosDaDescricao(null)).toEqual([]);
  });
});

describe("unidadesParecidas", () => {
  const alvo = unidade({ id: "alvo", marca: "Toyota", anio: 2021, preco_cents: 3_000_000_000 });
  const perto = unidade({ id: "perto", marca: "Ford", anio: 2020, preco_cents: 3_100_000_000 });
  const longe = unidade({ id: "longe", marca: "Toyota", anio: 2009, preco_cents: 600_000_000 });
  // 3.000.000.000 em dólares é outro número: comparar os dois mentiria.
  const dolares = unidade({ id: "dolares", marca: "Ford", anio: 2020, preco_cents: 3_000_000_000, moeda: "USD" });
  const soEntrega = unidade({ id: "entrega", marca: "Ford", anio: 2020, preco_cents: 3_000_000_000, tipo_de_precio: "entrega" });

  it("nunca sugere a própria e começa pela de preço mais próximo", () => {
    expect(unidadesParecidas([longe, alvo, perto], alvo).map((u) => u.id)).toEqual(["perto", "longe"]);
  });
  it("não compara preço entre moedas nem entre total e entrega", () => {
    expect(unidadesParecidas([dolares, soEntrega, perto], alvo)[0]?.id).toBe("perto");
  });
  it("sem alvo ficam as primeiras, até o máximo", () => {
    expect(unidadesParecidas([longe, perto, dolares], null, 2).map((u) => u.id)).toEqual(["longe", "perto"]);
  });
});
