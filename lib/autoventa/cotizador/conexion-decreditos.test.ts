/**
 * El cliente de Decreditos contra un servidor HTTP de mentira que responde con el
 * formato observado el 24/12/2026. Ninguna prueba sale a la red: el inicio de
 * sesión y la política, que faltan capturar, se inyectan con datos inventados.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { cotizar } from "./cotizar";
import { ErrorDeFuente, fuenteDecreditos, type PasosPorCapturar } from "./conexion-decreditos";

const MODELOS = [
  { codia: 170871, description: "STRADA 1.3 FIRE FLY VOLCANO CD CVT", brand: { id: 17, name: "FIAT" }, group: { id: 1, name: "STRADA" }, prices_from: 2024, prices_to: 2026 },
  { codia: 170870, description: "STRADA 1.3 FIRE FLY FREEDOM CD", brand: { id: 17, name: "FIAT" }, group: { id: 1, name: "STRADA" }, prices_from: 2024, prices_to: 2026 },
];
const GRILLA = [
  { Tipo: "Incluir", Cuotas: [] },
  { Tipo: "UVA", Cuotas: [{ plazo: 12, cuotas: [{ cuota: 3952324, producto: 7054, tasa: 41.5 }] }] },
  {
    Tipo: "Tradicional",
    Cuotas: [
      { plazo: 12, cuotas: [{ cuota: 4303317, producto: 7260, tasa: 62 }, { cuota: 4442624, producto: 7261, tasa: 68 }] },
      { plazo: 60, cuotas: [{ cuota: 1653808, producto: 7260, tasa: 43.5 }, { cuota: 1787937, producto: 7261, tasa: 48 }] },
    ],
  },
];
const PEDIDO = { marca: "Fiat", modelo: "Strada", version: "Volcano CD CVT", anio: 2026, ceroKm: true, montoAFinanciar: 35_770_000 };
const pasos: PasosPorCapturar = {
  iniciarSesion: async () => ({ token: "clave-inventada", deviceId: "d1", deviceToken: "t1", userId: "1", mail: "prueba@example.com", nombre: "Usuario Prueba" }),
  politica: async () => ({ maxLtv: 70, maxFin: 55_000_000, maxPlazo: 60 }),
};

let servidor: Server;
let url = "";
let pedidos: IncomingMessage[] = [];
type Respuesta = { status?: number; cuerpo?: string; ubicacion?: string; colgar?: boolean };
let fallas: Record<string, Respuesta> = {};

beforeAll(async () => {
  const normales: Record<string, string> = { "select-models": JSON.stringify(MODELOS), "price-models": '"51100000"', "grid-cuotas": JSON.stringify(GRILLA) };
  servidor = createServer((req, res) => {
    pedidos.push(req);
    const paso = new URL(req.url!, "http://x").pathname.replace("/api/simulador/", "");
    const f = fallas[paso];
    if (f?.colgar) return;
    res.writeHead(f?.status ?? 200, { "content-type": "application/json", ...(f?.ubicacion ? { location: f.ubicacion } : {}) });
    res.end(f?.cuerpo ?? normales[paso] ?? "null");
  });
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
  url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
afterAll(() => {
  servidor.closeAllConnections();
  servidor.close();
});
beforeEach(() => {
  pedidos = [];
  fallas = {};
});

const fuente = (extra: Partial<Parameters<typeof fuenteDecreditos>[1]> = {}) =>
  fuenteDecreditos({ usuario: "u", clave: "c" }, { pasos, url, ...extra });
const parametros = (paso: string) => {
  const req = pedidos.find((p) => p.url!.startsWith(`/api/simulador/${paso}?`))!;
  return Object.fromEntries(new URL(req.url!, "http://x").searchParams);
};

describe("Decreditos: el recorrido observado", () => {
  it("cotiza con los números de la respuesta, solo tradicional", async () => {
    const r = await cotizar(fuente(), PEDIDO);
    expect(r).toMatchObject({ tipo: "cotizada", codia: 170871, maximo: 35_770_000 });
    const mensaje = r.tipo === "cotizada" ? r.mensaje : "";
    expect(mensaje).toContain("12 meses: de $4.303.317 a $4.442.624");
    expect(mensaje).toContain("60 meses: de $1.653.808 a $1.787.937");
    expect(mensaje).not.toMatch(/3\.952\.324|UVA|tasa|%/);
  });

  it("manda los mismos parámetros y la misma autenticación que la web", async () => {
    await cotizar(fuente(), PEDIDO);
    expect(parametros("select-models")).toEqual({ valorInputVehicle: "Fiat - Strada Volcano CD CVT", valorInputAnio: "2026", tipoVehiculo: "auto", CEROKM: "true" });
    expect(parametros("price-models")).toEqual({
      modelSelect: "170871", valorInputAnio: "2026", "politicaAprob[0][MaxLTV]": "70", "politicaAprob[0][MaxFin]": "55000000", "politicaAprob[0][MaxPlazo]": "60", tipoVehiculo: "auto", CEROKM: "true",
    });
    expect(parametros("grid-cuotas")).toEqual({
      valorInputAnio: "2026", valorInputCapital: "35.770.000", valorInputVehicle: "FIAT - STRADA 1.3 FIRE FLY VOLCANO CD CVT", retorno: "0", priceMedia: "51100000", onlyIncluir: "true", onlyUva: "true",
      amountVip: "0", tipoVehiculo: "auto", userID: "1", user: "prueba@example.com", nombreUsuario: "Usuario Prueba", cilindrada_Moto: "", recurso: "Tradicional", codInfoAuto: "170871", CEROKM: "true",
    });
    expect(pedidos).toHaveLength(3);
    for (const p of pedidos) {
      expect(p.method).toBe("GET");
      expect(p.headers).toMatchObject({ authorization: "Bearer clave-inventada", "x-api-key": "clave-inventada", cookie: "device_id=d1; device_token=t1" });
    }
  });
});

describe("Decreditos: ante cualquier falla no hay números ni reintentos", () => {
  const grilla = (cuotas: unknown) => JSON.stringify([{ Tipo: "Tradicional", Cuotas: cuotas }]);
  it.each([
    ["401", "select-models", { status: 401 }, "sesion_vencida"],
    ["redirección al ingreso", "price-models", { status: 302, ubicacion: "http://127.0.0.1:1/login" }, "sesion_vencida"],
    ["500", "grid-cuotas", { status: 500 }, "error_de_la_financiera"],
    ["HTML en vez de JSON", "grid-cuotas", { cuerpo: "<html>Ingresar</html>" }, "formato_distinto"],
    ["valor que no es un número", "price-models", { cuerpo: '"0"' }, "formato_distinto"],
    ["cuota como texto", "grid-cuotas", { cuerpo: grilla([{ plazo: 12, cuotas: [{ cuota: "4303317" }] }]) }, "formato_distinto"],
    ["cuota con centavos", "grid-cuotas", { cuerpo: grilla([{ plazo: 12, cuotas: [{ cuota: 4303317.5 }] }]) }, "formato_distinto"],
    ["plazo repetido", "grid-cuotas", { cuerpo: grilla([12, 12].map((plazo) => ({ plazo, cuotas: [{ cuota: 1 }] }))) }, "formato_distinto"],
    ["sin tradicional", "grid-cuotas", { cuerpo: JSON.stringify([{ Tipo: "UVA", Cuotas: [] }]) }, "formato_distinto"],
    ["modelos sin código", "select-models", { cuerpo: JSON.stringify([{ description: "X", brand: { name: "FIAT" } }]) }, "formato_distinto"],
  ] as [string, string, Respuesta, string][])("%s", async (_caso, paso, falla, codigo) => {
    fallas = { [paso]: falla };
    const r = await cotizar(fuente(), PEDIDO);
    expect(r).toMatchObject({ tipo: "no_cotizada", motivo: "fuente_con_error", error: { codigo, paso } });
    expect(JSON.stringify(r)).not.toMatch(/\d{5,}|example\.com|clave-inventada/);
    expect(pedidos.filter((p) => p.url!.includes(paso))).toHaveLength(1);
  });

  it("si no responde, corta al límite", async () => {
    fallas = { "price-models": { colgar: true } };
    const inicio = Date.now();
    expect(await cotizar(fuente({ tiempoLimiteMs: 200 }), PEDIDO)).toMatchObject({ error: { codigo: "sin_respuesta" } });
    expect(Date.now() - inicio).toBeLessThan(2_000);
  });

  it("lo que falta capturar corta antes de salir a la red", async () => {
    expect(await cotizar(fuente({ pasos: undefined }), PEDIDO)).toMatchObject({ error: { codigo: "falta_captura", paso: "inicio de sesión" } });
    expect(await cotizar(fuente(), { ...PEDIDO, ceroKm: false, anio: 2020 })).toMatchObject({ error: { codigo: "falta_captura", paso: "autos usados" } });
    expect(pedidos).toEqual([]);
  });

  it("el error no lleva direcciones ni datos del usuario", () => {
    expect(new ErrorDeFuente("sesion_vencida", "grid-cuotas").message).toBe("sesion_vencida en grid-cuotas");
  });
});
