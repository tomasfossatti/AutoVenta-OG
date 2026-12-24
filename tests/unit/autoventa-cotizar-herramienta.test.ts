/**
 * autoventa_cotizar_cuotas de punta a punta, con la fuente simulada: se dobla
 * solo la base (dos agencias) y la actividad. La regla, el cotizador y el
 * registro son los de verdad.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AVISO_DE_PRUEBA } from "@/lib/autoventa/cotizador/simulado";
import { evaluarCuotas } from "@/lib/autoventa/cuotas-cotizadas";
import { traduzir } from "@/lib/i18n/dicionario";
import { TOOLS_AUTOVENTA } from "@/lib/mcp/tools/catalogo/autoventa";
import { bancoDeDuasEmpresas } from "@/tests/helpers/postgrest-de-duas-empresas";

vi.mock("@/lib/audit", () => ({ audit: vi.fn(async () => undefined) }));
vi.mock("@/lib/leads/activity-emitter", () => ({ emitLeadActivity: vi.fn(async () => ({ ok: true })) }));

const { autoventaCotizarCuotas } = await import("@/lib/mcp/tools/autoventa");

const LEAD = "11111111-1111-4111-8111-111111111111";
const LEAD_AJENO = "22222222-2222-4222-8222-222222222222";
const LEAD_OTRA_AGENCIA = "33333333-3333-4333-8333-333333333333";
const ficha = {
  product_id: "strada", organization_id: "org-a", condicion: "0km", modelo: "Strada", version: "Volcano CD CVT",
  anio: 2026, kilometros: null, combustible: null, transmision: null, color: null, estado: "disponible",
  tipo_de_precio: "total", codia: null as number | null, codia_para: null as string | null,
};

function montar(cambios: Partial<typeof ficha> = {}) {
  const banco = bancoDeDuasEmpresas({
    organizations: [{ id: "org-a", timezone: "America/Argentina/Buenos_Aires" }, { id: "org-b", timezone: null }],
    contacts: [
      { id: "contacto-1", organization_id: "org-a", is_personal: false },
      { id: "contacto-2", organization_id: "org-a", is_personal: false },
    ],
    crm_leads: [
      { id: LEAD, organization_id: "org-a", contact_id: "contacto-1" },
      { id: LEAD_AJENO, organization_id: "org-a", contact_id: "contacto-2" },
      { id: LEAD_OTRA_AGENCIA, organization_id: "org-b", contact_id: "contacto-1" },
    ],
    catalog_products: [
      { id: "strada", organization_id: "org-a", codigo: "A1", marca: "Fiat", ativo: true, preco_cents: 5_000_000_000, moeda: "ARS" },
      { id: "ajena", organization_id: "org-b", codigo: "B1", marca: "Fiat", ativo: true },
    ],
    catalog_vehicle_details: [{ ...ficha, ...cambios }, { ...ficha, product_id: "ajena", organization_id: "org-b" }],
    autoventa_cotizaciones: [],
  });
  const ctx = {
    organizationId: "org-a", contatoDoTurno: "contacto-1", role: "agent", actor: { type: "ai_agent", id: "run-1" },
    apiTokenId: "tok-1", requestId: "req-1", supabase: banco.cliente,
  } as unknown as Parameters<typeof autoventaCotizarCuotas.handler>[1];
  const cotizar = (cambio: Record<string, unknown> = {}) =>
    autoventaCotizarCuotas.handler(
      { lead_id: LEAD, codigo: "A1", monto_a_financiar: 20_000_000, ...cambio } as never,
      ctx,
    ) as Promise<Record<string, unknown>>;
  return { banco, cotizar };
}

beforeEach(() => {
  vi.stubEnv("AUTOVENTA_COTIZADOR", "simulado");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
});
afterEach(() => vi.unstubAllEnvs());

describe("autoventa_cotizar_cuotas", () => {
  it("entrega el mensaje armado, deja la cotización guardada y el código en la unidad", async () => {
    const { banco, cotizar } = montar();
    const r = await cotizar();
    expect(r.cotizada).toBe(true);
    expect(r.mensaje).toContain(AVISO_DE_PRUEBA);
    expect(r.mensaje).toContain("Fiat Strada Volcano CD CVT 0 km, financiando $20.000.000:");

    const [guardada] = banco.linhas("autoventa_cotizaciones");
    expect(guardada).toMatchObject({
      organization_id: "org-a", lead_id: LEAD, product_id: "strada", fuente: "simulado", codia: 2, monto_cents: 2_000_000_000,
    });
    expect(banco.linhas("catalog_vehicle_details")[0]).toMatchObject({ codia: 2, codia_para: expect.stringMatching(/^simulado\|/) });

    // Lo guardado respalda exactamente lo que el cliente va a leer.
    const cuotas = (guardada!.cuotas as { plazo: number; cuotas_cents: number[] }[]).map((p) => ({
      plazo: p.plazo,
      cuotas: p.cuotas_cents.map((c) => c / 100),
    }));
    const conocidas = { cotizaciones: [{ monto: 20_000_000, maximo: 35_000_000, cuotas }], otrosMontos: new Set<number>(), delCliente: new Set<number>() };
    expect(evaluarCuotas(String(r.mensaje), conocidas).pass).toBe(true);
  });

  it("con la entrega, la resta sobre el precio del stock la hace el código", async () => {
    const { banco, cotizar } = montar();
    const r = await cotizar({ monto_a_financiar: undefined, entrega: 20_000_000 });
    expect(r.mensaje).toContain("financiando $30.000.000:");
    expect(banco.linhas("autoventa_cotizaciones")[0]).toMatchObject({ monto_cents: 3_000_000_000 });
    expect(await cotizar({ monto_a_financiar: undefined, entrega: 50_000_000 })).toMatchObject({ motivo: "entrega_cubre_el_precio" });
  });

  it("sin monto, o con un precio que es solo la entrega, lo pregunta y no calcula", async () => {
    const pedido = { monto_a_financiar: undefined, entrega: 20_000_000 };
    expect(await montar().cotizar({ monto_a_financiar: undefined })).toMatchObject({ motivo: "falta_el_monto" });
    expect(await montar({ tipo_de_precio: "entrega" } as never).cotizar(pedido)).toMatchObject({ motivo: "falta_el_monto" });
  });

  it("si pide más que el máximo, informa el máximo y no da cuotas", async () => {
    const { banco, cotizar } = montar();
    const r = await cotizar({ monto_a_financiar: 40_000_000 });
    expect(r).toMatchObject({ cotizada: false, motivo: "monto_excede", maximo: 35_000_000 });
    expect(banco.linhas("autoventa_cotizaciones")[0]).toMatchObject({ cuotas: [], maximo_cents: 3_500_000_000 });
  });

  it.each([
    ["apagado", {}, {}, "cotizador_apagado"],
    ["modelo que no identifica", { version: "Endurance" }, {}, "modelo_no_identificado"],
    ["unidad reservada", { estado: "reservado" }, {}, "unidad_no_disponible"],
    ["ficha sin versión", { version: null as never }, {}, "ficha_incompleta"],
    ["unidad de otra agencia", {}, { codigo: "B1" }, "unidad_no_encontrada"],
    ["plazo que no existe", {}, { plazo_meses: 18 }, "plazo_no_disponible"],
  ] as const)("%s: pasa al vendedor y no devuelve ningún número", async (caso, cambios, pedido, motivo) => {
    if (caso === "apagado") vi.stubEnv("AUTOVENTA_COTIZADOR", "");
    const { banco, cotizar } = montar(cambios as Partial<typeof ficha>);
    const r = await cotizar(pedido);
    expect(r).toMatchObject({ cotizada: false, motivo, instruccion: expect.stringContaining("request_human_handoff") });
    expect(r).not.toHaveProperty("mensaje");
    expect(JSON.stringify(r)).not.toMatch(/\d{4,}/);
    expect(banco.linhas("autoventa_cotizaciones")).toEqual([]);
  });

  it.each([LEAD_AJENO, LEAD_OTRA_AGENCIA])("el negocio de otra persona se rechaza sin escribir nada (%s)", async (lead_id) => {
    const { banco, cotizar } = montar();
    expect(await cotizar({ lead_id })).toMatchObject({ permitido: false });
    expect(banco.linhas("autoventa_cotizaciones")).toEqual([]);
  });

  it("un código guardado para otra versión no se usa: se vuelve a identificar", async () => {
    const { banco, cotizar } = montar({ codia: 1, codia_para: "simulado|FIAT|STRADA|FREEDOM CD|2026|0km" });
    expect((await cotizar()).cotizada).toBe(true);
    expect(banco.linhas("autoventa_cotizaciones")[0]).toMatchObject({ codia: 2 });
  });
});

describe("las capacidades del fork en IA › Agentes", () => {
  it.each(TOOLS_AUTOVENTA.flatMap((c) => [c.rotulo, c.explicacao, c.oQueToca].map((texto) => [c.name, texto] as const)))(
    "%s está en español: %s",
    (_nombre, texto) => {
      expect(traduzir(texto, "es")).not.toBe(texto);
    },
  );
});
