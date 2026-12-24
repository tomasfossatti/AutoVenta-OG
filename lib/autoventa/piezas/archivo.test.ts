import { describe, expect, it } from "vitest";

import { COMBUSTIBLES, TRANSMISIONES } from "@/lib/catalogo/vehiculo";

import { datosDe, precioEscrito, type UnidadParaPieza } from "./archivo";

const u: UnidadParaPieza = {
  id: "a", nombre: "Toyota Corolla XEI", condicion: "usado", anio: 2020, kilometros: 62000, combustible: "diesel",
  transmision: "automatica", color: null, foto: null, disponible: true, precio_cents: 1, moneda: "ARS", tipo_de_precio: "total",
};

describe("datosDe", () => {
  it("escribe los datos como se leen", () => {
    expect(datosDe(u)).toEqual({ nombre: "Toyota Corolla XEI", datos: ["2020", "62.000 km", "Diésel", "Automática"] });
  });
  it("no repite el año que ya está en el nombre, y un 0 km no muestra kilómetros", () => {
    expect(datosDe({ ...u, nombre: "Fiat Cronos 2020 🚗", condicion: "0km", kilometros: 12 })).toMatchObject({ nombre: "Fiat Cronos 2020", datos: ["0 km", "Diésel", "Automática"] });
  });
  it("conoce todos los combustibles y cajas del stock", () => {
    for (const combustible of COMBUSTIBLES) for (const transmision of TRANSMISIONES) expect(datosDe({ ...u, combustible, transmision }).datos).toHaveLength(4);
  });
});

describe("precioEscrito", () => {
  it("nombra la entrega y deja el precio total como estaba", () => {
    const total = precioEscrito(u, 600_000_000);
    expect(total).toMatch(/6\.000\.000$/);
    expect(precioEscrito({ ...u, tipo_de_precio: "entrega" }, 600_000_000)).toBe(`Entrega ${total}`);
  });
});
