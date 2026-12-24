import { describe, expect, it } from "vitest";

import { cotizar, type Pedido } from "./cotizar";
import { leerCuotasTradicionales, leerModelos, leerValor } from "./decreditos";
import { elegirModelo } from "./elegir-modelo";
import type { FuenteDeCotizacion, Modelo } from "./fuente";
import { modoDelCotizador } from "./simulado";

const modelo = (codia: number, descripcion: string): Modelo => ({ codia, marca: "FIAT", descripcion });
const MODELOS = [
  modelo(170907, "600 1.2T HYBRID EDCT"),
  modelo(170871, "STRADA 1.3 FIRE FLY VOLCANO CD CVT"),
  modelo(170910, "TORO 1.3T VOLCANO 4X2 AT L/26"),
  modelo(170911, "TORO 2.2TDI VOLCANO 4X4 AT L/26 "),
];
const PEDIDO: Pedido = {
  marca: "Fiat",
  modelo: "Strada",
  version: "1.3 Fire Fly Volcano CD CVT",
  anio: 2026,
  ceroKm: true,
  montoAFinanciar: 35_770_000,
};

const fuente: FuenteDeCotizacion = {
  nombre: "decreditos",
  politica: async () => ({ maxLtv: 70, maxFin: 55_000_000, maxPlazo: 60 }),
  buscarModelos: async () => MODELOS,
  valor: async () => 51_100_000,
  cuotas: async () => [{ plazo: 60, cuotas: [1_787_937, 1_653_808] }],
};

describe("formato de Decreditos", () => {
  it("lee modelos, valor y solo las cuotas tradicionales", () => {
    expect(leerModelos([{ codia: 1, description: "MOBI ", brand: { name: "FIAT" }, extra: 1 }])).toEqual([
      modelo(1, "MOBI"),
    ]);
    expect(leerValor("51100000")).toBe(51_100_000);
    expect(
      leerCuotasTradicionales([
        { Tipo: "Incluir", Cuotas: [] },
        { Tipo: "UVA", Cuotas: [{ plazo: 12, cuotas: [{ cuota: 3_952_324 }] }] },
        { Tipo: "Tradicional", Cuotas: [{ plazo: 12, cuotas: [{ cuota: 4_303_317 }, { cuota: 4_442_624 }] }] },
      ]),
    ).toEqual([{ plazo: 12, cuotas: [4_303_317, 4_442_624] }]);
  });

  it("una respuesta con otra forma falla en vez de adivinar", () => {
    expect(() => leerValor("")).toThrow();
    expect(() => leerValor({ error: "sesion vencida" })).toThrow();
    expect(() => leerModelos("<html>")).toThrow();
    expect(() => leerCuotasTradicionales({})).toThrow();
  });
});

describe("elegirModelo", () => {
  it("elige por versión, no el primero de la lista", () => {
    expect(elegirModelo(MODELOS, PEDIDO)?.codia).toBe(170871);
  });
  it("con dos candidatos o sin versión no elige", () => {
    expect(elegirModelo(MODELOS, { marca: "Fiat", modelo: "Toro", version: "Volcano" })).toBeNull();
    expect(elegirModelo(MODELOS, { marca: "Fiat", modelo: "Strada", version: "" })).toBeNull();
    expect(elegirModelo(MODELOS, { marca: "Ford", modelo: "Strada", version: "Volcano" })).toBeNull();
  });
});

describe("cotizar", () => {
  it("arma el mensaje con los números de la fuente", async () => {
    const r = await cotizar(fuente, PEDIDO);
    expect(r).toMatchObject({ tipo: "cotizada", codia: 170871 });
    expect(r.tipo === "cotizada" && r.mensaje).toContain("60 meses: de $1.653.808 a $1.787.937");
  });
  it("el máximo es el menor entre el porcentaje y el tope", async () => {
    expect(await cotizar(fuente, { ...PEDIDO, montoAFinanciar: 40_000_000 })).toMatchObject({
      tipo: "monto_excede",
      maximo: 35_770_000,
    });
  });
  it("con el código guardado no busca por nombre", async () => {
    const sinBusqueda = { ...fuente, buscarModelos: async () => Promise.reject(new Error("no se busca")) };
    expect(await cotizar(sinBusqueda, { ...PEDIDO, version: "Volcano", codia: 170871 })).toMatchObject({
      tipo: "cotizada",
      codia: 170871,
      unidad: "Fiat Strada Volcano 0 km",
      maximo: 35_770_000,
      cuotas: [{ plazo: 60, cuotas: [1_787_937, 1_653_808] }],
    });
  });

  it("un plazo que no existe no se reemplaza por otro", async () => {
    expect(await cotizar(fuente, { ...PEDIDO, plazo: 36 })).toEqual({
      tipo: "no_cotizada",
      motivo: "plazo_no_disponible",
    });
  });
  it("si la fuente falla, no hay número", async () => {
    const rota = { ...fuente, valor: async () => Promise.reject(new Error("401")) };
    expect(await cotizar(rota, PEDIDO)).toMatchObject({ tipo: "no_cotizada", motivo: "fuente_con_error" });
  });
});

describe("modoDelCotizador", () => {
  const local = { AUTOVENTA_COTIZADOR: "simulado", NEXT_PUBLIC_APP_URL: "http://localhost:3000" };
  it("la simulada solo existe en una instalación local", () => {
    expect(modoDelCotizador(local)).toBe("simulado");
    expect(modoDelCotizador({})).toBeNull();
    expect(modoDelCotizador({ ...local, NEXT_PUBLIC_APP_URL: "https://autoventacrm.com" })).toBeNull();
    expect(modoDelCotizador({ ...local, NODE_ENV: "production" })).toBeNull();
    expect(modoDelCotizador({ AUTOVENTA_COTIZADOR: "decreditos", NODE_ENV: "production" })).toBe("decreditos");
  });
});
