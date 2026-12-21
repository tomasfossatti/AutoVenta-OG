import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { crmSearchProducts } from "@/lib/mcp/tools/comercio";
import type { McpContext } from "@/lib/mcp/types";

vi.mock("@/lib/instalacao/modulos", async (orig) => ({
  ...(await orig<typeof import("@/lib/instalacao/modulos")>()),
  moduloLigadoComMemo: vi.fn(async () => false),
}));

/**
 * FORK AUTOVENTA: EL AGENTE BUSCA EL STOCK POR RANGO DE PRECIO.
 *
 * Es lo que necesita el seguimiento que recomienda "algo en el rango de lo que
 * buscabas": precio mínimo, máximo y moneda, con o sin término. La moneda es
 * obligatoria porque el stock mezcla pesos y dólares, y la unidad reservada no
 * se ofrece aunque entre en el rango.
 */
const BASE = {
  descricao: null,
  categoria: null,
  capacidade: null,
  moeda: "ARS",
  controla_estoque: false,
  quantidade: 0,
  ativo: true,
  fotos: [],
};
const GOL = { ...BASE, id: "p-gol", codigo: "GOL-18", nome: "Volkswagen Gol Trend 2018", marca: "Volkswagen", preco_cents: 1_500_000_000 };
const ARGO = { ...BASE, id: "p-argo", codigo: "ARGO-21", nome: "Fiat Argo Drive 2021", marca: "Fiat", preco_cents: 1_900_000_000 };
const CRONOS = { ...BASE, id: "p-cronos", codigo: "CRONOS-20", nome: "Fiat Cronos Like 2020", marca: "Fiat", preco_cents: 1_800_000_000 };
const T_CROSS = { ...BASE, id: "p-tcross", codigo: "TCROSS-22", nome: "Volkswagen T-Cross 2022", marca: "Volkswagen", preco_cents: 2_500_000_000 };
const ONIX_USD = { ...BASE, id: "p-onix", codigo: "ONIX-19", nome: "Chevrolet Onix 2019", marca: "Chevrolet", preco_cents: 1_900_000, moeda: "USD" };

const ficha = (product_id: string, estado: string) => ({
  product_id, condicion: "usado", modelo: "x", version: "x", anio: 2020, kilometros: 50000,
  combustible: "nafta", transmision: "manual", color: "Blanco", estado,
});
const FICHAS = [
  ficha("p-gol", "disponible"),
  ficha("p-argo", "disponible"),
  ficha("p-cronos", "reservado"),
  ficha("p-tcross", "disponible"),
  ficha("p-onix", "disponible"),
];

function ctx(opciones: { sinBanco?: boolean } = {}): McpContext {
  const produtos = [GOL, ARGO, CRONOS, T_CROSS, ONIX_USD];
  const supabase = {
    from: (tabela: string) => {
      if (opciones.sinBanco) throw new Error(`no debía leer ${tabela}`);
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        maybeSingle: async () => ({ data: null, error: null }),
        range: async () => ({ data: produtos, error: null, count: produtos.length }),
        in: async () =>
          tabela === "catalog_vehicle_details" ? { data: FICHAS, error: null } : { data: [], error: null },
      };
      return q;
    },
  };
  return {
    organizationId: "22222222-2222-4222-8222-222222222222",
    role: "agent",
    actor: { type: "ai_agent", id: "run-1", agent_id: "agent-1" },
    supabase,
  } as unknown as McpContext;
}

type Resultado = {
  produtos: Array<{ codigo: string; disponivel: boolean }>;
  empate?: boolean;
  motivo?: string;
  mensagem?: string;
};
const buscar = async (input: Record<string, unknown>, c = ctx()) =>
  (await crmSearchProducts.handler({ limite: 8, somente_disponiveis: true, ...input } as never, c)) as Resultado;
const codigos = (r: Resultado) => r.produtos.map((p) => p.codigo);

describe("búsqueda del stock por rango de precio", () => {
  it("solo rango: devuelve las disponibles de esa moneda dentro del rango", async () => {
    const r = await buscar({ precio_min: 16_000_000, precio_max: 22_000_000, moneda: "ARS" });
    // Cronos (18 M) entra en el rango pero está reservado; Onix está en dólares.
    expect(codigos(r)).toEqual(["ARGO-21"]);
    expect(r.empate).toBe(false);
  });

  it("solo techo: lo más cercano al techo va primero", async () => {
    const r = await buscar({ precio_max: 20_000_000, moneda: "ARS" });
    expect(codigos(r)).toEqual(["ARGO-21", "GOL-18"]);
  });

  it("solo piso: lo más cercano al piso va primero", async () => {
    const r = await buscar({ precio_min: 15_000_000, moneda: "ARS" });
    expect(codigos(r)).toEqual(["GOL-18", "ARGO-21", "TCROSS-22"]);
  });

  it("término y rango juntos: el rango recorta lo que encontró el término", async () => {
    const r = await buscar({ termo: "volkswagen", precio_max: 20_000_000, moneda: "ARS" });
    expect(codigos(r)).toEqual(["GOL-18"]);
  });

  it("la moneda se acepta en minúscula y compara contra el stock en dólares", async () => {
    const entrada = z.object(crmSearchProducts.inputSchema).parse({ precio_max: 20_000, moneda: "usd" });
    expect(entrada.moneda).toBe("USD");
    const r = await buscar(entrada);
    expect(codigos(r)).toEqual(["ONIX-19"]);
  });

  it("sin unidades en el rango: vacío declarado y la orden de no estirar el rango", async () => {
    const r = await buscar({ precio_min: 30_000_000, precio_max: 40_000_000, moneda: "ARS" });
    expect(r.produtos).toEqual([]);
    expect(r.motivo).toBe("nao_encontrado");
    expect(r.mensagem).toMatch(/no hay unidades entre/);
    expect(r.mensagem).toMatch(/No ofrezcas una unidad fuera de ese rango/);
  });

  it("el término encuentra algo, pero nada en el rango: dice que es el rango", async () => {
    // Chevrolet existe, pero el Onix está en dólares: en pesos no entra.
    const r = await buscar({ termo: "chevrolet", precio_max: 20_000_000, moneda: "ARS" });
    expect(r.produtos).toEqual([]);
    expect(r.mensagem).toMatch(/no hay unidades hasta/);
  });

  it("precio sin moneda: lo devuelve al modelo sin leer el catálogo", async () => {
    const r = await buscar({ precio_max: 20_000_000 }, ctx({ sinBanco: true }));
    expect(r.produtos).toEqual([]);
    expect(r.mensagem).toMatch(/indicá la moneda/);
  });

  it("mínimo mayor que máximo: lo devuelve al modelo sin leer el catálogo", async () => {
    const r = await buscar({ precio_min: 30_000_000, precio_max: 10_000_000, moneda: "ARS" }, ctx({ sinBanco: true }));
    expect(r.mensagem).toMatch(/mínimo es mayor que el máximo/);
  });

  it("sin término ni rango: pide uno de los dos", async () => {
    const r = await buscar({}, ctx({ sinBanco: true }));
    expect(r.produtos).toEqual([]);
    expect(r.mensagem).toMatch(/termo/);
  });

  it("CONTROLE: la búsqueda por término sola sigue igual", async () => {
    const r = await buscar({ termo: "fiat" });
    expect(codigos(r)).toEqual(["ARGO-21"]);
  });
});
