import { describe, expect, it } from "vitest";

import {
  decisionDeNovedadSchema,
  leerNovedad,
  precioDelTexto,
  unidadPorNombre,
  unidadPorRespuesta,
  type UnidadDelStock,
} from "./novedades-de-stock";

const unidad = (o: Partial<UnidadDelStock> & Pick<UnidadDelStock, "id" | "nombre">): UnidadDelStock => ({
  marca: null,
  modelo: null,
  version: null,
  anio: null,
  estado: "disponible",
  precioCents: 100,
  moneda: "USD",
  ...o,
});

describe("leerNovedad: el estado", () => {
  it.each([
    ["Vendida la Hilux", "vendido"],
    ["se vendió el gol!", "vendido"],
    ["Hoy vendimos la Amarok", "vendido"],
    ["Reservada", "reservado"],
    ["la ranger se reservó hasta el lunes", "reservado"],
    ["Señada la Hilux", "reservado"],
    ["Se cayó la venta del Gol", "disponible"],
    ["se cayó la reserva, disponible de nuevo", "disponible"],
    ["La Cronos vuelve a estar disponible", "disponible"],
  ] as const)("%s → %s", (texto, estado) => {
    expect(leerNovedad(texto, { esRespuesta: false })?.estado).toBe(estado);
  });

  it.each(["todavía no se vendió", "no está vendida", "la Cronos todavía no está reservada", "sin reservar por ahora", "¿se vendió la Hilux?", "buen día gente", ""])(
    "%s → nada",
    (texto) => {
      expect(leerNovedad(texto, { esRespuesta: false })).toBeNull();
    },
  );
});

describe("leerNovedad: el precio", () => {
  it("con verbo de cambio y moneda", () => {
    expect(leerNovedad("La Hilux baja a U$S 28.000", { esRespuesta: false })).toEqual({
      estado: null,
      precio: { cents: 2_800_000, moneda: "USD" },
    });
    expect(leerNovedad("el gol queda en $ 9.500.000", { esRespuesta: false })?.precio).toEqual({ cents: 950_000_000, moneda: "ARS" });
  });

  it("con escala y sin moneda: la moneda queda para la unidad", () => {
    expect(leerNovedad("bajó de 30 a 28 mil", { esRespuesta: false })?.precio).toEqual({ cents: 2_800_000, moneda: null });
    expect(leerNovedad("nuevo precio 9,5 millones", { esRespuesta: false })?.precio).toEqual({ cents: 950_000_000, moneda: null });
  });

  it("un aviso con precio pero sin verbo de cambio no es novedad (es la descripción de un auto)", () => {
    expect(leerNovedad("Gol Trend 2015, precio $ 9.800.000", { esRespuesta: false })).toBeNull();
  });

  it("respondiendo a la foto, el número solo alcanza", () => {
    expect(leerNovedad("28 mil", { esRespuesta: true })?.precio).toEqual({ cents: 2_800_000, moneda: null });
    expect(leerNovedad("28000 dólares", { esRespuesta: true })?.precio).toEqual({ cents: 2_800_000, moneda: "USD" });
  });

  it("no confunde el año, los kilómetros ni un número chico con un precio", () => {
    expect(leerNovedad("baja la 2020", { esRespuesta: false })).toBeNull();
    expect(leerNovedad("ahora tiene 80 mil km", { esRespuesta: false })).toBeNull();
    expect(leerNovedad("ahora 28.000 km", { esRespuesta: false })).toBeNull();
    expect(leerNovedad("baja a 28", { esRespuesta: false })).toBeNull();
  });

  it("estado y precio juntos", () => {
    expect(leerNovedad("Disponible de nuevo, queda en U$S 27.500", { esRespuesta: false })).toEqual({
      estado: "disponible",
      precio: { cents: 2_750_000, moneda: "USD" },
    });
  });
});

describe("precioDelTexto", () => {
  it("toma el último de varios", () => {
    expect(precioDelTexto("de U$S 30.000 pasa a U$S 28.000")).toEqual({ cents: 2_800_000, moneda: "USD" });
  });
  it("sin moneda ni escala, solo con permiso para el número pelado", () => {
    expect(precioDelTexto("28000")).toBeNull();
    expect(precioDelTexto("28000", true)).toEqual({ cents: 2_800_000, moneda: null });
  });
});

describe("unidadPorRespuesta", () => {
  const lotes = [{ fotos: ["f1", "f2"], textos: ["t1"] }, { fotos: ["f3"], textos: [] }];
  const cargadas = new Map([["f2", "hilux"]]);
  const aplicadas = new Map([["n1", "gol"]]);

  it("responde a una foto del lote cargado, a otra foto o al texto del mismo lote", () => {
    expect(unidadPorRespuesta("f2", lotes, cargadas, aplicadas)).toBe("hilux");
    expect(unidadPorRespuesta("f1", lotes, cargadas, aplicadas)).toBe("hilux");
    expect(unidadPorRespuesta("t1", lotes, cargadas, aplicadas)).toBe("hilux");
  });
  it("responde a una novedad ya aplicada", () => {
    expect(unidadPorRespuesta("n1", lotes, cargadas, aplicadas)).toBe("gol");
  });
  it("un lote que nunca se cargó, o un mensaje suelto, no da unidad", () => {
    expect(unidadPorRespuesta("f3", lotes, cargadas, aplicadas)).toBeNull();
    expect(unidadPorRespuesta("x", lotes, cargadas, aplicadas)).toBeNull();
  });
});

describe("unidadPorNombre", () => {
  const unidades = [
    unidad({ id: "hilux20", nombre: "Toyota Hilux SRV 4x4 2020", marca: "Toyota", modelo: "Hilux", version: "SRV 4x4", anio: 2020 }),
    unidad({ id: "hilux18", nombre: "Toyota Hilux DX 2018", marca: "Toyota", modelo: "Hilux", version: "DX", anio: 2018 }),
    unidad({ id: "gol", nombre: "Volkswagen Gol Trend 2015", marca: "Volkswagen", modelo: "Gol", version: "Trend", anio: 2015 }),
    unidad({ id: "corolla", nombre: "Toyota Corolla 2019", marca: "Toyota", modelo: "Corolla", anio: 2019, estado: "vendido" }),
  ];

  it("una sola unidad nombrada", () => {
    expect(unidadPorNombre("se vendió el Gol", unidades, "vendido")).toBe("gol");
  });
  it("dos que empatan: no propone; el año o la versión desempatan", () => {
    expect(unidadPorNombre("vendida la hilux", unidades, "vendido")).toBeNull();
    expect(unidadPorNombre("vendida la hilux 2020", unidades, "vendido")).toBe("hilux20");
    expect(unidadPorNombre("reservada la hilux srv", unidades, "reservado")).toBe("hilux20");
  });
  it("la marca sola no nombra a nadie", () => {
    expect(unidadPorNombre("vendimos un toyota", unidades, "vendido")).toBeNull();
  });
  it("la unidad que ya está en ese estado no compite", () => {
    expect(unidadPorNombre("vendido el corolla", unidades, "vendido")).toBeNull();
    expect(unidadPorNombre("el corolla vuelve a estar disponible", unidades, "disponible")).toBe("corolla");
  });
});

describe("decisionDeNovedadSchema", () => {
  const ids = { mensaje_id: "11111111-1111-4111-8111-111111111111", producto_id: "22222222-2222-4222-8222-222222222222" };
  it("aplicada con estado, con precio o con los dos; ignorada sin nada más", () => {
    expect(decisionDeNovedadSchema.safeParse({ destino: "aplicada", ...ids, estado: "vendido", precio: null }).success).toBe(true);
    expect(
      decisionDeNovedadSchema.safeParse({ destino: "aplicada", ...ids, estado: null, precio: { cents: 2_800_000, moneda: "USD" } }).success,
    ).toBe(true);
    expect(decisionDeNovedadSchema.safeParse({ destino: "ignorada", mensaje_id: ids.mensaje_id }).success).toBe(true);
  });
  it("rechaza una aplicada vacía, la seña y campos de más", () => {
    expect(decisionDeNovedadSchema.safeParse({ destino: "aplicada", ...ids, estado: null, precio: null }).success).toBe(false);
    expect(decisionDeNovedadSchema.safeParse({ destino: "aplicada", ...ids, estado: "senado", precio: null }).success).toBe(false);
    expect(decisionDeNovedadSchema.safeParse({ destino: "ignorada", ...ids }).success).toBe(false);
  });
});
