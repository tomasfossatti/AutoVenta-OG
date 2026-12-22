import { describe, expect, it, vi } from "vitest";

import {
  evaluateBeforeSend,
  kilometrosDelStockGate,
  runBeforeSend,
  type GateContext,
  type RunBeforeSendArgs,
} from "@/lib/agent-engine/guardrails/before-send";
import {
  evaluarKilometros,
  leerKilometrosConocidos,
  numerosDelCliente,
  type UnidadDelStock,
} from "@/lib/autoventa/kilometros-del-stock";

const u = (nombre: string, modelo: string, anio: number, ...kilometros: number[]): UnidadDelStock => ({
  nombre,
  modelo,
  anio,
  kilometros,
});
const V6 = u("Volkswagen Amarok V6 Comfortline 2019", "Amarok", 2019, 109_000);
const AMAROK_22 = u("Volkswagen Amarok Comfortline 2022", "Amarok", 2022, 98_000);
const KICKS = u("Nissan Kicks Advance 2020", "Kicks", 2020, 127_000);
const TRACKER = u("Chevrolet Tracker Premier LTZ 2017", "Tracker", 2017, 140_000);
const P208 = u("Peugeot 208 Allure 2021", "208", 2021, 45_000);
const STOCK = [V6, KICKS, TRACKER, P208];

const evaluar = (cuerpo: string, cliente: string[] = [], unidades = STOCK) =>
  evaluarKilometros(cuerpo, { unidades, delCliente: numerosDelCliente(cliente) });

/** El mensaje real del 22/12/2026, tal como lo recibió el cliente. */
const MENSAJE_REAL =
  "hola, como va?\n\nla amarok comfortline 2022 que viste en el aviso no la tengo cargada, ya no esta en el stock\n\n" +
  "lo parecido que tengo disponible es una amarok v6 comfortline 2019 automatica 4x4 con 89.000 km, entrega minima de $21.500.000\n\nte sirve para que la mires?";

describe("los kilómetros salen de la ficha", () => {
  it("frena el mensaje real que salió con 89.000 km y enseña el número correcto", () => {
    const v = evaluar(MENSAJE_REAL, ["¡Hola! Quiero más información"]);
    expect(v.pass).toBe(false);
    if (!v.pass) {
      expect(v.reason).toContain("89.000 km");
      expect(v.reason).toContain("Amarok V6 Comfortline 2019: 109.000 km");
      expect(v.reason).not.toContain("Kicks");
    }
  });

  it("deja salir el mismo mensaje con el número de la ficha", () => {
    expect(evaluar(MENSAJE_REAL.replace("89.000", "109.000")).pass).toBe(true);
  });

  it.each([
    "la amarok tiene 98 mil km",
    "la amarok tiene 98000 kilómetros",
    "la amarok, kilometraje: 98.000",
    "la kicks esta disponible, es la advance 2020 automatica con 140.000 km",
    "tengo la kicks con 127.000 km y la tracker con 127.000 km",
    "tiene 98.000 km",
    "98.000 km tiene la amarok",
    "el 208 tiene 54.000 km",
  ])("frena: %s", (cuerpo) => {
    expect(evaluar(cuerpo).pass).toBe(false);
  });

  it.each([
    "la amarok tiene 109 mil km",
    "la Amárok tiene 109000 kilómetros",
    "tengo la kicks con 127.000 km y la tracker con 140.000 km",
    "tiene 127.000 km",
    "109.000 km tiene la amarok",
    "el 208 tiene 45.000 km, entrega minima de $12.208.000",
    "la amarok 2022 no la tengo, esta tiene 109.000 km y es 2019",
    "la amarok no la tengo, te muestro otra con 127.000 km, la kicks",
  ])("deja salir: %s", (cuerpo) => {
    expect(evaluar(cuerpo)).toEqual({ pass: true });
  });

  it("con dos unidades del mismo modelo, los km tienen que ser los del año escrito", () => {
    const dos = [V6, AMAROK_22];
    expect(evaluar("la amarok 2019 tiene 109.000 km", [], dos).pass).toBe(true);
    expect(evaluar("la amarok 2022 tiene 98.000 km", [], dos).pass).toBe(true);
    const v = evaluar("la amarok 2019 tiene 98.000 km", [], dos);
    expect(v.pass).toBe(false);
    if (!v.pass) expect(v.reason).toContain("98.000 km con año 2019");
  });

  it("frena el año cambiado cuando va junto a los km", () => {
    expect(evaluar("la kicks 2021 tiene 127.000 km").pass).toBe(false);
  });

  it.each([
    ["joya, una amarok highline 2011 con 206.000 km", "206.000 km"],
    ["joya, anoto la amarok 2015 y 107.000 km", "tiene 107 mil"],
    ["dale, el corsa 2011 con 180.000 km entra", "un corsa 2011 con gnc, 180 mil km"],
    ["son 163.000 km, no?", "163"],
  ])("no confunde el usado del cliente: %s", (cuerpo, cliente) => {
    expect(evaluar(cuerpo, [cliente]).pass).toBe(true);
  });

  it.each([
    "tomamos usados de 2010 en adelante con hasta 300.000 km",
    "hoy no tengo ninguna camioneta con menos de 50 mil km",
    "la kicks tiene garantia por 100.000 km",
    "hay que hacerle el service cada 10.000 km",
    "estamos a 12 km de cipolletti",
    "entrega minima de $21.500.000, es 2019",
  ])("no toca lo que no describe una unidad: %s", (cuerpo) => {
    expect(evaluar(cuerpo).pass).toBe(true);
  });

  it("si la ficha no trae km, no deja inventarlos", () => {
    const v = evaluar("la oroch tiene 80.000 km", [], [u("Renault Oroch 2021", "Oroch", 2021)]);
    expect(v.pass).toBe(false);
    if (!v.pass) expect(v.reason).toContain("la ficha no trae kilómetros");
  });

  it("sin stock de vehículos no hace nada", () => {
    expect(evaluar("la amarok tiene 1.000.000 km", [], []).pass).toBe(true);
    expect(evaluarKilometros("la amarok tiene 89.000 km", null).pass).toBe(true);
  });
});

describe("el control está en la cadena de envío", () => {
  it("veta con su código y no llega al paso siguiente", () => {
    const ctx = {
      body: MENSAJE_REAL,
      kilometrosDelStock: { unidades: STOCK, delCliente: new Set<number>() },
    } as unknown as GateContext;
    const r = evaluateBeforeSend(ctx, [kilometrosDelStockGate]);
    expect(r.veto).toMatchObject({ gate: "kilometros_del_stock", code: "kilometros_no_coinciden" });
  });
});

describe("el envío real", () => {
  const enviar = async (body: string, extra: Partial<RunBeforeSendArgs> = {}, falla = false) => {
    const cliente = { query: vi.fn(async () => ({ rows: [], rowCount: 1 })), release: vi.fn() };
    const pool = {
      connect: vi.fn(async () => cliente),
      query: vi.fn(async (sql: string) => {
        if (!sql.includes("catalog_vehicle_details")) return { rows: [], rowCount: 0 };
        if (falla) throw new Error("sin permiso");
        return { rows: [{ nome: V6.nombre, descricao: null, modelo: "Amarok", anio: 2019, kilometros: 109_000 }] };
      }),
    };
    const send = vi.fn(async () => ({ kind: "sent" }));
    const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() };
    const r = await runBeforeSend({
      pool,
      log,
      tenantId: "org-1",
      leadId: "contacto-1",
      channelSessionId: "canal-1",
      body,
      optedOutThisTurn: false,
      crmDailyLimit: null,
      now: new Date("2026-12-22T17:05:00Z"),
      gates: [kilometrosDelStockGate],
      enforceInternalVocabulary: true,
      send,
      ...extra,
    } as unknown as RunBeforeSendArgs);
    return { r, send, log };
  };

  it("el mensaje con km equivocados no llega al canal", async () => {
    const { r, send } = await enviar(MENSAJE_REAL);
    expect(r).toMatchObject({ status: "vetoed", code: "kilometros_no_coinciden" });
    expect(send).not.toHaveBeenCalled();
  });

  it("el mensaje corregido sale", async () => {
    const { send } = await enviar(MENSAJE_REAL.replace("89.000", "109.000"));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("no revisa lo que escribió una persona", async () => {
    const { send } = await enviar(MENSAJE_REAL, { enforceInternalVocabulary: undefined });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("si no puede leer el stock, el mensaje sale y queda registrado el error", async () => {
    const { send, log } = await enviar(MENSAJE_REAL, {}, true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(log.error).toHaveBeenCalled();
  });
});

describe("la lectura de la base", () => {
  it("un mensaje sin kilómetros no consulta nada", async () => {
    const query = vi.fn();
    expect(await leerKilometrosConocidos({ query } as never, "org", "contacto", "hola, como va?")).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it("filtra por organización en las dos consultas y suma los km de la descripción", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [{ nome: "Renault Oroch 2021", descricao: "Única mano, 80.000 km", modelo: "Oroch", anio: 2021, kilometros: null }],
      })
      .mockResolvedValueOnce({ rows: [{ texto: "la mia tiene 163 mil" }, { texto: null }] });
    const k = await leerKilometrosConocidos({ query } as never, "org-1", "contacto-1", "la oroch tiene 80.000 km");
    expect(k?.unidades[0]?.kilometros).toEqual([80_000]);
    expect(k?.delCliente.has(163_000)).toBe(true);
    for (const [sql, valores] of query.mock.calls) {
      expect(sql).toContain("organization_id = $1");
      expect(valores[0]).toBe("org-1");
    }
  });
});
