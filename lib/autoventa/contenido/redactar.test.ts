import { beforeEach, describe, expect, it, vi } from "vitest";

const runModelCall = vi.hoisted(() => vi.fn());
vi.mock("@/lib/agent-engine/edge/llm/run-model-call", () => ({ runModelCall }));

import { redactarOtraVersion, redactarTanda, type Conexion } from "./redactar";
import type { Lugar, Unidad } from "./reglas";

const c = { pool: {}, cfg: {}, tenantId: "org" } as unknown as Conexion;
const ficha = { marca: { tono: "Cercano", palabras_no: ["impecable"] }, negocio: {}, canales: {}, contenido: {}, pauta: {} };
const lugar = (n: number): Lugar => ({ n, prevista_para: "2026-12-28T22:00:00.000Z", formato: "reel", pilar: "Decidí bien" });
const unidad: Unidad = {
  id: "11111111-1111-4111-8111-111111111111",
  nombre: "Auto Uno",
  condicion: "usado",
  anio: 2019,
  kilometros: 82_000,
  combustible: "nafta",
  transmision: "manual",
  color: null,
  precio_cents: 13_600_000_00,
  moneda: "ARS",
};
const pieza = (n: number, guion = "Fijate el service", u: string | null = null) => ({
  n,
  unidad: u,
  gancho: "Mirá esto",
  guion,
  copy: "Escribinos",
  grabacion: { plano: "Selfie", lugar: "Salón", que_mostrar: "El tablero" },
});
const responde = (toolName: string, input: unknown) =>
  runModelCall.mockResolvedValueOnce({ result: { toolCalls: [{ toolName, input }] } });
const entrega = (...publicaciones: unknown[]) => responde("entregar_publicaciones", { publicaciones });
const pedido = { lugares: [lugar(1), lugar(2)], semana: [lugar(1), lugar(2)], unidades: [unidad], evitar: ["Gancho viejo"], huso: "America/Argentina/Buenos_Aires" };

beforeEach(() => runModelCall.mockReset());

describe("redactarTanda", () => {
  it("si todo está bien, llama una sola vez y resuelve la unidad", async () => {
    entrega(pieza(1, "Sale $13.600.000", "U1"), pieza(2));
    const r = await redactarTanda(c, ficha, pedido);
    expect(r?.map((x) => x.product_id)).toEqual([unidad.id, null]);
    expect(runModelCall).toHaveBeenCalledTimes(1);
    const e = runModelCall.mock.calls[0]![2];
    expect(e).toMatchObject({ tenantId: "org", purpose: "contenido_semana" });
    expect(e.model).toBeUndefined();
    expect(e.messages[0].content).toContain("Gancho viejo");
  });

  it("rehace solo la que falló el control y no toca la otra", async () => {
    entrega(pieza(1, "Está impecable"), pieza(2, "La que estaba bien"));
    entrega(pieza(1, "Corregida"), pieza(2, "No la pidieron"));
    const r = await redactarTanda(c, ficha, pedido);
    expect(r?.map((x) => x.guion)).toEqual(["Corregida", "La que estaba bien"]);
    expect(runModelCall.mock.calls[1]![2].messages[0].content).toContain("«impecable»");
  });

  it("completa la que no llegó; si tampoco llega, no devuelve una semana a medias", async () => {
    entrega(pieza(1));
    entrega(pieza(2));
    expect(await redactarTanda(c, ficha, pedido)).toHaveLength(2);
    entrega(pieza(1));
    entrega();
    expect(await redactarTanda(c, ficha, pedido)).toBeNull();
    expect(runModelCall).toHaveBeenCalledTimes(4);
  });

  it("una unidad inventada queda sin unidad", async () => {
    entrega(pieza(1, "Hola", "U9"), pieza(2));
    expect((await redactarTanda(c, ficha, pedido))?.[0]?.product_id).toBeNull();
  });
});

describe("redactarOtraVersion", () => {
  const { n: _n, unidad: _u, ...actual } = pieza(1);
  const e = { formato: "reel" as const, pilar: "Decidí bien", actual, unidad: null, comentario: "Más corto" };

  it("manda el comentario y devuelve la versión", async () => {
    responde("entregar_version", { ...actual, guion: "Corto" });
    expect((await redactarOtraVersion(c, ficha, e))?.guion).toBe("Corto");
    expect(runModelCall.mock.calls[0]![2]).toMatchObject({ purpose: "contenido_otra_version" });
    expect(runModelCall.mock.calls[0]![2].messages[0].content).toContain("Más corto");
  });

  it("reintenta una vez y se rinde", async () => {
    responde("entregar_version", {});
    responde("entregar_version", {});
    expect(await redactarOtraVersion(c, ficha, e)).toBeNull();
    expect(runModelCall).toHaveBeenCalledTimes(2);
  });
});
