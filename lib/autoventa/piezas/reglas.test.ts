import { describe, expect, it } from "vitest";

import { diaParaLaUnidad, horarioDe, piezaVigente, trabaParaPublicar, varianteDe, varianteSiguiente, VARIANTES } from "./reglas";

const HUSO = "America/Argentina/Buenos_Aires";
const ahora = new Date("2026-12-23T15:00:00Z");

describe("trabaParaPublicar", () => {
  const p = { formato: "post" as const, archivos: 1, copy: "Hola", prevista_para: "2026-12-24T15:00:00Z" };
  it.each([
    ["sale", p, true, null],
    ["con la publicación apagada no sale nada", p, false, "apagada"],
    ["sin imagen", { ...p, archivos: 0 }, true, "sin_archivo"],
    ["un reel todavía no sale solo", { ...p, formato: "reel" as const }, true, "sin_archivo"],
    ["con un dato por completar", { ...p, copy: "Tiene [completar: confirmar service]" }, true, "por_completar"],
    ["con la fecha pasada", { ...p, prevista_para: "2026-12-23T14:00:00Z" }, true, "fecha_pasada"],
    ["sin margen para programarla", { ...p, prevista_para: "2026-12-23T15:04:00Z" }, true, "fecha_pasada"],
  ])("%s", (_n, pub, prendida, esperado) => {
    expect(trabaParaPublicar(pub, prendida, ahora)).toBe(esperado);
  });
});

describe("piezaVigente", () => {
  const pieza = { variante: "marco" as const, precio_cents: 100, moneda: "ARS", kilometros: 5 };
  const hoy = { disponible: true, precio_cents: 100, moneda: "ARS", kilometros: 5, tipo_de_precio: "total" };
  it("vale mientras la unidad no cambie", () => {
    expect(piezaVigente(pieza, hoy)).toBe(true);
    expect(piezaVigente(pieza, { ...hoy, precio_cents: 90 })).toBe(false);
    // El mismo monto pasó de precio total a entrega: la imagen dejó de ser cierta.
    expect(piezaVigente(pieza, { ...hoy, tipo_de_precio: "entrega" })).toBe(false);
    expect(piezaVigente({ ...pieza, tipo_de_precio: "entrega" }, { ...hoy, tipo_de_precio: "entrega" })).toBe(true);
    expect(piezaVigente(pieza, { ...hoy, moneda: "USD" })).toBe(false);
    expect(piezaVigente(pieza, { ...hoy, kilometros: 6 })).toBe(false);
    expect(piezaVigente(pieza, { ...hoy, disponible: false })).toBe(false);
    expect(piezaVigente(pieza, null)).toBe(false);
  });
  it("si la imagen no muestra el precio, que cambie no importa", () => {
    expect(piezaVigente({ ...pieza, precio_cents: null }, { ...hoy, precio_cents: 1 })).toBe(true);
  });
});

describe("cuándo y con qué diseño", () => {
  it("el primer día libre desde mañana, y al mediodía de la agencia", () => {
    expect(diaParaLaUnidad(ahora, HUSO, "2026-12-28", new Set())).toBe("2026-12-24");
    expect(diaParaLaUnidad(ahora, HUSO, "2026-12-28", new Set(["2026-12-24", "2026-12-25"]))).toBe("2026-12-26");
    expect(horarioDe("2026-12-24", "post", HUSO)).toBe("2026-12-24T15:00:00.000Z");
  });
  it("con todo ocupado no se va más allá de lo que muestra la pantalla", () => {
    const dias = Array.from({ length: 11 }, (_, i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10));
    expect(diaParaLaUnidad(ahora, HUSO, "2026-12-28", new Set(dias))).toBe("2026-12-24");
  });
  it("cambiar el diseño recorre todos y vuelve al primero", () => {
    let v = varianteDe("a0709913-3333-4000-8000-000000000001");
    const vistas = new Set([v]);
    for (let i = 0; i < VARIANTES.length; i++) vistas.add((v = varianteSiguiente(v)));
    expect(vistas.size).toBe(VARIANTES.length);
    expect(v).toBe(varianteDe("a0709913-3333-4000-8000-000000000001"));
  });
});
