import type pg from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La lectura de fotos con el modelo simulado: lo que se mide acá es la puerta,
 * no la calidad de la IA. Que un modelo sin visión NUNCA reciba las fotos, que
 * las fotos viajen como imagen por `runModelCall` con el punto propio, y que
 * cada falla llegue a la pantalla como un motivo entendible.
 */
const binding = vi.fn();
const llamar = vi.fn();
/** `settings.llm` de la organización, como lo devuelve la consulta del módulo. */
let llmDeLaOrg: { provider: string | null; modelo: string | null } | null = null;

vi.mock("@/lib/agent-engine/edge/llm/binding-do-ponto", () => ({
  bindingOuNulo: (...args: unknown[]) => binding(...args),
}));
vi.mock("@/lib/agent-engine/edge/llm/run-model-call", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  runModelCall: (...args: unknown[]) => llamar(...args),
}));

const { LlmNotConfiguredError } = await import("@/lib/agent-engine/edge/llm/credentials");
const { LlmBudgetExceededError } = await import("@/lib/agent-engine/edge/llm/run-model-call");
const { leerFotosDelAuto } = await import("./carga-desde-fotos-leitura");

const pool = {
  query: vi.fn(async (sql: string) => ({ rows: sql.includes("from organizations") && llmDeLaOrg ? [llmDeLaOrg] : [] })),
} as unknown as pg.Pool;
const FOTO = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0x00]), mime: "image/jpeg" as const };
const entrada = (texto = "") => ({ pool, cfg: {}, tenantId: "org-1", fotos: [FOTO, FOTO], texto });

function respuestaConPropuesta(input: unknown) {
  return { result: { toolCalls: [{ toolName: "proponer_unidad", input }] } };
}

beforeEach(() => {
  binding.mockReset().mockResolvedValue(null);
  llmDeLaOrg = { provider: "google", modelo: "gemini-2.5-flash" };
  llamar.mockReset();
});

describe("leerFotosDelAuto", () => {
  it("con el modelo de la organización sin visión (DeepSeek) no manda las fotos", async () => {
    llmDeLaOrg = { provider: "deepseek", modelo: "deepseek-chat" };
    const r = await leerFotosDelAuto(entrada());
    expect(r).toEqual({ ok: false, motivo: "sin_vision", modelo: "deepseek-chat" });
    expect(llamar).not.toHaveBeenCalled();
  });

  it("el aviso de visión no depende de que el modelo sin visión tenga clave", async () => {
    // El caso que la prueba en pantalla encontró: DeepSeek elegido y sin clave
    // cargada. Pedir primero la clave cambiaba "elegí un modelo que lea fotos"
    // por "la IA no está configurada", que no le dice a la persona qué hacer.
    llmDeLaOrg = { provider: "deepseek", modelo: "deepseek-chat" };
    expect(await leerFotosDelAuto(entrada())).toMatchObject({ ok: false, motivo: "sin_vision" });
  });

  it("organización sin modelo elegido: sin_ia", async () => {
    llmDeLaOrg = { provider: null, modelo: null };
    expect(await leerFotosDelAuto(entrada())).toEqual({ ok: false, motivo: "sin_ia" });
  });

  it("el modelo elegido para el punto manda sobre el de la organización", async () => {
    llmDeLaOrg = { provider: "deepseek", modelo: "deepseek-chat" };
    binding.mockResolvedValue({ provider: "google", model_id: "gemini-2.5-flash" });
    llamar.mockResolvedValue(respuestaConPropuesta({ marca: "Fiat", modelo: "Cronos", precio: 21000000 }));
    const r = await leerFotosDelAuto(entrada());
    expect(r.ok).toBe(true);
    expect(binding).toHaveBeenCalledWith(pool, "org-1", "autoventa_ficha_desde_fotos", expect.anything());
  });

  it("las fotos viajan como imagen, con el texto del mensaje y el punto propio", async () => {
    llamar.mockResolvedValue(respuestaConPropuesta({ marca: "Toyota", modelo: "Hilux", precio: "U$S 30.000" }));
    const r = await leerFotosDelAuto(entrada("Hilux 2020 80 mil km"));
    expect(r).toMatchObject({ ok: true, borrador: { nombre: "Toyota Hilux", moneda: "USD", precio: "30.000" } });
    const [, , pedido] = llamar.mock.calls[0]!;
    expect(pedido.purpose).toBe("autoventa_ficha_desde_fotos");
    expect(pedido.tenantId).toBe("org-1");
    const partes = pedido.messages[0].content as { type: string; mediaType?: string; text?: string }[];
    expect(partes.filter((p) => p.type === "file").map((p) => p.mediaType)).toEqual(["image/jpeg", "image/jpeg"]);
    expect(partes[0]!.text).toContain("Hilux 2020 80 mil km");
    expect(Object.keys(pedido.tools)).toEqual(["proponer_unidad"]);
  });

  it("modelo con visión pero sin clave utilizable: sin_ia", async () => {
    llamar.mockRejectedValue(new LlmNotConfiguredError());
    expect(await leerFotosDelAuto(entrada())).toEqual({ ok: false, motivo: "sin_ia" });
  });

  it("con el tope de gasto alcanzado, el motivo es sin_presupuesto", async () => {
    llamar.mockRejectedValue(new LlmBudgetExceededError());
    expect(await leerFotosDelAuto(entrada())).toEqual({ ok: false, motivo: "sin_presupuesto" });
  });

  it("si el modelo no llama a la herramienta, no hay borrador inventado", async () => {
    llamar.mockResolvedValue({ result: { toolCalls: [] } });
    expect(await leerFotosDelAuto(entrada())).toMatchObject({ ok: false, motivo: "no_leyo" });
  });

  it("una falla del proveedor vuelve como fallo, sin tirar la ruta", async () => {
    llamar.mockRejectedValue(new Error("401 invalid api key"));
    expect(await leerFotosDelAuto(entrada())).toMatchObject({ ok: false, motivo: "fallo" });
  });
});
