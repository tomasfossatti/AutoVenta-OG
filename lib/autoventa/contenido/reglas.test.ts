import { describe, expect, it } from "vitest";

import { controlarTextos, esMomentoDelCron, importesDe, lunesDe, repartir, semanasDe, turnoDePilares, type Textos } from "./reglas";

const HUSO = "America/Argentina/Buenos_Aires";
const PILARES = ["Decidí bien (40%)", "¿Te conviene cambiar? (30%)", "Ya lo eligieron (20%)", "En el salón (10%)"];
const contenido = (n: number) => ({
  pilares: PILARES,
  formatos: ["reel", "carrusel", "post", "historia"] as ("reel" | "carrusel" | "post" | "historia")[],
  publicaciones_por_semana: n,
});
const DOMINGO = new Date("2026-12-27T20:30:00Z"); // 17:30 en Argentina

describe("la semana", () => {
  it("empieza el lunes, en el huso de la agencia", () => {
    expect(lunesDe("2026-12-27")).toBe("2026-12-21");
    expect(lunesDe("2026-12-28")).toBe("2026-12-28");
    // Lunes 01:00 UTC todavía es domingo en Argentina.
    expect(semanasDe(new Date("2026-12-28T01:00:00Z"), HUSO)).toEqual({ actual: "2026-12-21", proxima: "2026-12-28" });
  });

  it("el cron genera solo el domingo desde las 17", () => {
    expect(esMomentoDelCron(DOMINGO, HUSO)).toBe(true);
    expect(esMomentoDelCron(new Date("2026-12-27T19:59:00Z"), HUSO)).toBe(false);
    expect(esMomentoDelCron(new Date("2026-12-26T20:30:00Z"), HUSO)).toBe(false);
  });
});

describe("el reparto", () => {
  it.each([1, 4, 7, 10, 21])("con frecuencia %i crea esa cantidad, dentro de la semana y sin repetir horario", (n) => {
    const l = repartir({ semana: "2026-12-28", ahora: DOMINGO, huso: HUSO, contenido: contenido(n) });
    expect(l).toHaveLength(n);
    expect(l.map((x) => x.n)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    const fechas = l.map((x) => x.prevista_para);
    expect(new Set(fechas).size).toBe(n);
    expect([...fechas].sort()).toEqual(fechas);
    expect(fechas[0]! >= "2026-12-28T03:00").toBe(true);
    expect(fechas.at(-1)! < "2027-01-04T03:00").toBe(true);
  });

  it("con 4 usa los 4 formatos en 4 días distintos", () => {
    const l = repartir({ semana: "2026-12-28", ahora: DOMINGO, huso: HUSO, contenido: contenido(4) });
    expect(new Set(l.map((x) => x.formato)).size).toBe(4);
    expect(new Set(l.map((x) => x.prevista_para.slice(0, 10))).size).toBe(4);
  });

  it("la semana en curso arranca mañana, y el domingo ya no tiene lugar", () => {
    const jueves = new Date("2026-12-24T15:00:00Z");
    const l = repartir({ semana: "2026-12-21", ahora: jueves, huso: HUSO, contenido: contenido(4) });
    expect(l).toHaveLength(4);
    expect(l[0]!.prevista_para >= "2026-12-25T03:00").toBe(true);
    expect(repartir({ semana: "2026-12-21", ahora: DOMINGO, huso: HUSO, contenido: contenido(4) })).toEqual([]);
  });

  it("los pesos de los pilares se cumplen entre semanas", () => {
    const cuenta = (p: string) => turnoDePilares(PILARES, 0, 100).filter((x) => x === p).length;
    expect(PILARES.map(cuenta)).toEqual([40, 30, 20, 10]);
    // De a 4 por semana, el de 10% igual sale dentro de las primeras tres.
    expect(turnoDePilares(PILARES, 0, 12)).toContain(PILARES[3]);
    expect(turnoDePilares(PILARES, 4, 4)).toEqual(turnoDePilares(PILARES, 0, 8).slice(4));
  });

  it("sin porcentajes, todos pesan igual", () => {
    expect(turnoDePilares(["a", "b"], 0, 4)).toEqual(["a", "b", "a", "b"]);
  });
});

const textos = (guion: string): Textos => ({
  gancho: "Mirá esto antes de comprar",
  guion,
  copy: "Escribinos",
  grabacion: { plano: "Selfie", lugar: "Salón", que_mostrar: "El tablero" },
});
const unidad = { precio_cents: 13_600_000_00, kilometros: 82_000 };
const tipos = (guion: string, u: typeof unidad | null = unidad, no: string[] = []) =>
  controlarTextos(textos(guion), u, no).map((p) => p.tipo);

describe("el control del texto", () => {
  it.each(["Sale $13.600.000", "Sale 13,6 millones", "Son 13.600.000 pesos", "Unos 14 millones", "Tiene 82.000 km", "Tiene 82 mil kilómetros"])(
    "deja pasar el dato real: %s",
    (g) => expect(tipos(g)).toEqual([]),
  );

  it.each([
    ["Sale $12.900.000", "importe"],
    ["Sale 13,5 millones", "importe"],
    ["Son USD 18.000", "importe"],
    ["Tiene 28.000 km", "kilometros"],
    ["Tiene el service al día", "estado"],
    ["Único dueño", "estado"],
    ["Tasa del 0%", "porcentaje"],
    ["Crédito aprobado en el acto", "promesa"],
    ["Financiamos sin veraz", "promesa"],
  ])("marca lo que no es del stock: %s", (g, tipo) => expect(tipos(g)).toContain(tipo));

  it("lo que quedó para completar no es una afirmación, y el consejo general tampoco", () => {
    expect(tipos("Tiene [completar: confirmar service al día]")).toEqual([]);
    expect(tipos("Pedí que tenga el service al día", null)).toEqual([]);
  });

  it("sin unidad no puede haber importes, pero sí números sueltos", () => {
    expect(tipos("Con $5.000.000 arrancás", null)).toEqual(["importe"]);
    expect(tipos("3 cosas para revisar en 2 minutos, modelo 2019", null)).toEqual([]);
  });

  it("encuentra las palabras prohibidas enteras y sin importar tildes", () => {
    expect(tipos("Está IMPECABLE", unidad, ["impecable"])).toEqual(["palabra"]);
    expect(tipos("Consulta precio por privado", unidad, ["consultá precio por privado"])).toEqual(["palabra"]);
    expect(tipos("Impecablemente", unidad, ["impecable"])).toEqual([]);
  });

  it("lee la escala de cada importe", () => {
    expect(importesDe("USD 18 mil y $ 1.234.567")).toMatchObject([{ valor: 18_000 }, { valor: 1_234_567 }]);
  });
});
