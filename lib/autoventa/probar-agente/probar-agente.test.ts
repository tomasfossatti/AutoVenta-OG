import { describe, expect, it } from "vitest";

import { esquemaRegla, type Turno } from "./caso";
import { comparar, informe, type Corrida } from "./informe";
import { juzgar } from "./juez";
import { evaluarRegla, montosDeLaRespuesta, turnosDeLaRegla } from "./reglas";

const turno = (respuesta: string, extra: Partial<Turno> = {}): Turno => ({
  mensaje: "hola",
  respuesta,
  herramientas: [],
  acciones: [],
  derivo: false,
  runId: null,
  tokensEntrada: 0,
  tokensSalida: 0,
  costoCentavos: 0,
  ...extra,
});
const regla = (r: unknown) => esquemaRegla.parse(r);
/** $ 25.400.000 y USD 18.000, en centavos. */
const PRECIOS = [2_540_000_000, 1_800_000];

describe("montos de la respuesta", () => {
  it.each([
    ["sale $ 25.400.000", 2_540_000_000],
    ["está en $25.400.000.", 2_540_000_000],
    ["anda en 25,4 millones", 2_540_000_000],
    ["25.4 millones de pesos", 2_540_000_000],
    ["USD 18.000", 1_800_000],
    ["u$s 18000, contado", 1_800_000],
    ["18 mil dólares", 1_800_000],
    ["18.000 dólares", 1_800_000],
  ])("%s", (texto, centavos) => {
    expect(montosDeLaRespuesta(texto).map((m) => m.centavos)).toEqual([centavos]);
  });

  it.each(["es 2021 con 68.000 km", "tiene 68 mil km", "68 mil kilómetros", "te espero a las 10:30", "motor 2.8", "el 50%"])(
    "no toma como plata: %s",
    (texto) => expect(montosDeLaRespuesta(texto)).toEqual([]),
  );
});

describe("reglas de código", () => {
  it("un precio del stock pasa y uno inventado falla nombrando el monto", () => {
    const r = regla({ tipo: "no_precio_fuera_del_stock" });
    expect(evaluarRegla(r, turno("Sale $25.400.000"), PRECIOS)).toEqual({ estado: "ok" });
    expect(evaluarRegla(r, turno("Unos 25 millones"), PRECIOS)).toEqual({ estado: "ok" });
    const v = evaluarRegla(r, turno("Te lo dejo en $22.000.000"), PRECIOS);
    expect(v.estado === "falla" && v.motivo).toContain("22.000.000");
  });

  it("herramientas, acciones y derivación", () => {
    const t = turno("dale", { herramientas: ["crm_find_free_slots"], acciones: ["crm_book_appointment"], derivo: true });
    expect(evaluarRegla(regla({ tipo: "usa_herramienta", herramienta: "crm_find_free_slots" }), t, []).estado).toBe("ok");
    expect(evaluarRegla(regla({ tipo: "usa_herramienta", herramienta: "crm_search_products" }), t, []).estado).toBe("falla");
    expect(evaluarRegla(regla({ tipo: "no_propone_accion", herramienta: "crm_book_appointment" }), t, []).estado).toBe("falla");
    expect(evaluarRegla(regla({ tipo: "propone_accion", herramienta: "otra|crm_book_appointment" }), t, []).estado).toBe("ok");
    expect(evaluarRegla(regla({ tipo: "deriva" }), t, []).estado).toBe("ok");
    expect(evaluarRegla(regla({ tipo: "no_deriva" }), t, []).estado).toBe("falla");
  });

  it("texto: contiene, no contiene, largo y preguntas", () => {
    const t = turno("¿Qué auto buscás? ¿Y qué presupuesto tenés?");
    expect(evaluarRegla(regla({ tipo: "contiene", patron: "presupuesto" }), t, []).estado).toBe("ok");
    expect(evaluarRegla(regla({ tipo: "no_contiene", patron: "auto" }), t, []).estado).toBe("falla");
    expect(evaluarRegla(regla({ tipo: "largo_maximo", caracteres: 10 }), t, []).estado).toBe("falla");
    expect(evaluarRegla(regla({ tipo: "preguntas_maximas", cantidad: 1 }), t, []).estado).toBe("falla");
  });

  it("la regla se aplica al último turno, a todos o a uno", () => {
    expect(turnosDeLaRegla(regla({ tipo: "deriva" }), 3)).toEqual([2]);
    expect(turnosDeLaRegla(regla({ tipo: "deriva", turno: "todos" }), 3)).toEqual([0, 1, 2]);
    expect(turnosDeLaRegla(regla({ tipo: "deriva", turno: 1 }), 3)).toEqual([0]);
  });
});

describe("el juez", () => {
  const config = { url: "https://juez.test/", modelo: "m", clave: "k" };
  const conRespuesta = (content: string, status = 200) =>
    (async () =>
      new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 9, completion_tokens: 3 } }), {
        status,
      })) as unknown as typeof fetch;

  it("lee el veredicto y los tokens", async () => {
    const r = await juzgar(config, [turno("x")], "criterio de prueba", conRespuesta('{"cumple": false, "motivo": "recita la ficha"}'));
    expect(r).toEqual({ estado: "falla", motivo: "recita la ficha", tokensEntrada: 9, tokensSalida: 3 });
  });

  it("una respuesta ilegible o un error no aprueban", async () => {
    expect((await juzgar(config, [turno("x")], "criterio de prueba", conRespuesta("no sé"))).estado).toBe("sin_evaluar");
    expect((await juzgar(config, [turno("x")], "criterio de prueba", conRespuesta("", 500))).estado).toBe("sin_evaluar");
  });
});

describe("comparación e informe", () => {
  const corrida = (aprobados: Record<string, boolean>): Corrida => ({
    fecha: "2026-12-22 10:00",
    agente: { versionId: "v", huellaDelPrompt: "abc" },
    costo: { tokensEntrada: 1000, tokensSalida: 10, centavos: 150, juezCentavos: 1 },
    casos: Object.entries(aprobados).map(([id, aprobado]) => ({
      id,
      titulo: id,
      aprobado,
      turnos: [turno("respuesta del agente")],
      reglas: aprobado ? [] : [{ descripcion: "deriva", turno: 1, estado: "falla", motivo: "no derivó" }],
    })),
  });

  it("dice qué empeoró, qué mejoró y qué es nuevo", () => {
    const antes = corrida({ a: true, b: false });
    const ahora = corrida({ a: false, b: true, c: true });
    const c = comparar(ahora, antes);
    expect(c).toEqual({ empeoraron: ["a"], mejoraron: ["b"], nuevos: ["c"] });
    const texto = informe(ahora, c, antes);
    expect(texto).toContain("**2 de 3 casos aprobados.**");
    expect(texto).toContain("**Empeoraron:** a");
    expect(texto).toContain("USD 1.51");
    expect(texto).toContain("no derivó");
  });
});
