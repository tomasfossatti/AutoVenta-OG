import { describe, expect, it } from "vitest";

import {
  anioDeLaLectura,
  borradorDeLaLectura,
  codigoSugerido,
  combustibleDeLaLectura,
  condicionDeLaLectura,
  instruccionesDeLectura,
  kilometrosDeLaLectura,
  monedaDeLaLectura,
  nombreDeLaUnidad,
  precioDeLaLectura,
  transmisionDeLaLectura,
} from "./carga-desde-fotos";

const HOY = new Date("2026-12-18T12:00:00Z");

describe("precioDeLaLectura", () => {
  it.each([
    [30000, "30.000"],
    ["U$S 30.000", "30.000"],
    ["$ 25.500.000", "25.500.000"],
    ["25 mil", "25.000"],
    ["25,5 mil", "25.500"],
    ["18 millones", "18.000.000"],
    ["$18.500.000,00", "18.500.000"],
  ])("%j → %s", (entrada, esperado) => {
    expect(precioDeLaLectura(entrada)).toBe(esperado);
  });

  it("precio cero, vacío o ilegible queda vacío para completar a mano", () => {
    for (const v of [0, "", "consultar", null, undefined, -5]) expect(precioDeLaLectura(v)).toBe("");
  });
});

describe("monedaDeLaLectura", () => {
  it.each([
    ["USD", 30000, "USD"],
    [null, "U$S 30.000", "USD"],
    [null, "US$ 12.000", "USD"],
    ["dólares", 1, "USD"],
    ["$", 25000000, "ARS"],
    [null, "$ 25.000.000", "ARS"],
    [null, null, "ARS"],
  ])("moneda %j con precio %j → %s", (moneda, precio, esperado) => {
    expect(monedaDeLaLectura(moneda, precio)).toBe(esperado);
  });
});

describe("año y km", () => {
  it("el año fuera de rango no se acepta (lectura equivocada)", () => {
    expect(anioDeLaLectura("2020", HOY)).toBe("2020");
    expect(anioDeLaLectura(2027, HOY)).toBe("2027");
    expect(anioDeLaLectura(2028, HOY)).toBe("");
    expect(anioDeLaLectura("1890", HOY)).toBe("");
    expect(anioDeLaLectura("modelo nuevo", HOY)).toBe("");
  });

  it.each([
    ["80.000 km", "80000"],
    [80000, "80000"],
    ["80 mil km", "80000"],
    ["120k", "120000"],
    ["0 km", "0"],
    ["", ""],
    ["3.000.000", ""],
  ])("km %j → %j", (entrada, esperado) => {
    expect(kilometrosDeLaLectura(entrada)).toBe(esperado);
  });
});

describe("combustible, transmisión y condición", () => {
  it.each([
    ["Nafta", "nafta"],
    ["gasolina", "nafta"],
    ["Diésel", "diesel"],
    ["2.8 TDI", "diesel"],
    ["GNC", "gnc"],
    ["híbrido", "hibrido"],
    ["eléctrico", "electrico"],
    ["no se sabe", ""],
  ])("combustible %j → %j", (entrada, esperado) => {
    expect(combustibleDeLaLectura(entrada)).toBe(esperado);
  });

  it.each([
    ["Automática", "automatica"],
    ["AT", "automatica"],
    ["CVT", "automatica"],
    ["manual", "manual"],
    ["MT", "manual"],
    ["", ""],
  ])("transmisión %j → %j", (entrada, esperado) => {
    expect(transmisionDeLaLectura(entrada)).toBe(esperado);
  });

  it("condición: la palabra manda; sin ella, cero km es 0 km y el resto usado", () => {
    expect(condicionDeLaLectura("0 km", "")).toBe("0km");
    expect(condicionDeLaLectura("nuevo", "")).toBe("0km");
    expect(condicionDeLaLectura("usado", "0")).toBe("usado");
    expect(condicionDeLaLectura(null, "0")).toBe("0km");
    expect(condicionDeLaLectura(null, "")).toBe("usado");
    expect(condicionDeLaLectura(null, "45000")).toBe("usado");
  });
});

describe("nombre y código", () => {
  it("no repite la marca cuando el modelo ya la trae", () => {
    expect(nombreDeLaUnidad({ marca: "Toyota", modelo: "Toyota Hilux", version: "SRV", anio: "2020" })).toBe(
      "Toyota Hilux SRV 2020",
    );
    expect(nombreDeLaUnidad({ marca: "Fiat", modelo: "Cronos", version: "", anio: "" })).toBe("Fiat Cronos");
  });

  it("el código sugerido sale del modelo y el año, sin acentos ni espacios", () => {
    const b = { marca: "Peugeot", ficha: { modelo: "208 Allure", anio: "2022" } } as Parameters<typeof codigoSugerido>[0];
    expect(codigoSugerido(b, "7k3q")).toBe("208-ALLURE-2022-7K3Q");
    const vacio = { marca: "", ficha: { modelo: "", anio: "" } } as Parameters<typeof codigoSugerido>[0];
    expect(codigoSugerido(vacio, "ab12")).toBe("UNIDAD-AB12");
  });
});

describe("borradorDeLaLectura", () => {
  it("convierte una lectura completa en el borrador de la pantalla", () => {
    const b = borradorDeLaLectura(
      {
        marca: "toyota",
        modelo: "hilux",
        version: "SRV 4x4",
        anio: "2020",
        kilometros: "80.000 km",
        combustible: "Diesel",
        transmision: "Automática",
        color: "gris plata",
        condicion: "usado",
        precio: "U$S 30.000",
        moneda: null,
        descripcion: "Cuero, service oficial.",
      },
      HOY,
    );
    expect(b).toEqual({
      nombre: "Toyota Hilux SRV 4x4 2020",
      marca: "Toyota",
      precio: "30.000",
      moneda: "USD",
      descripcion: "Cuero, service oficial.",
      ficha: {
        condicion: "usado",
        modelo: "Hilux",
        version: "SRV 4x4",
        anio: "2020",
        kilometros: "80000",
        combustible: "diesel",
        transmision: "automatica",
        color: "Gris Plata",
      },
      faltantes: [],
      variosVehiculos: false,
    });
  });

  it("lo que el modelo no supo queda vacío y en faltantes, sin inventar", () => {
    const b = borradorDeLaLectura({ marca: "Fiat", modelo: "Cronos", anio: "N/A", precio: "consultar" }, HOY);
    expect(b?.ficha.anio).toBe("");
    expect(b?.precio).toBe("");
    expect(b?.faltantes).toEqual(["anio", "kilometros", "precio", "combustible", "transmision", "color"]);
  });

  it("un 0 km sin km escritos tiene 0 km, y los km no faltan", () => {
    const b = borradorDeLaLectura({ marca: "Ford", modelo: "Ranger", condicion: "0km" }, HOY);
    expect(b?.ficha.kilometros).toBe("0");
    expect(b?.faltantes).not.toContain("kilometros");
  });

  it("avisa cuando las fotos son de varios autos", () => {
    expect(borradorDeLaLectura({ marca: "VW", varios_vehiculos: true }, HOY)?.variosVehiculos).toBe(true);
  });

  it("una respuesta que no es objeto no produce borrador", () => {
    expect(borradorDeLaLectura("no es json", HOY)).toBeNull();
    expect(borradorDeLaLectura({ marca: { raro: true } }, HOY)).toBeNull();
  });
});

describe("instruccionesDeLectura", () => {
  it("lleva la regla de no inventar y la de las monedas", () => {
    const s = instruccionesDeLectura();
    expect(s).toMatch(/No inventes/);
    expect(s).toMatch(/U\$S/);
    expect(s).toMatch(/proponer_unidad/);
  });
});
