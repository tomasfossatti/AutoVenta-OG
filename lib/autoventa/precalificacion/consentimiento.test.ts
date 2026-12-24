import { describe, expect, it } from "vitest";

import { leerConsentimiento, leerDnis, textoDeConsentimiento, type MensajeLeido } from "./consentimiento";

const TEXTO = textoDeConsentimiento("Autos Prueba");
let n = 0;
const m = (direction: "inbound" | "outbound", body: string): MensajeLeido => ({ id: `m${++n}`, direction, body, created_at: `2026-12-24T12:00:${String(n % 60).padStart(2, "0")}Z` });
const pidiendo = (...respuestas: string[]) => leerConsentimiento([m("outbound", TEXTO), ...respuestas.map((r) => m("inbound", r))], TEXTO);

describe("el consentimiento lo lee el código, no la IA", () => {
  it.each([
    ["ACEPTO 30123456"],
    ["acepto, mi dni es 30.123.456"],
    ["Sí, 30123456"],
    ["si 30123456"],
    ["Dale! 30 123 456"],
    ["Acepto", "30123456"],
    ["30123456", "ACEPTO"],
    ["¿para qué es?", "ah bueno, autorizo. 30123456"],
    ["no acepto", "bueno dale, acepto 30123456"],
    ["acepto 20-30123456-3"],
  ])("vale: %s %s", (...r) => expect(pidiendo(...r).tipo).toBe("completo"));

  it.each([
    ["30123456", "falta_aceptar"],
    ["¿y si acepto qué pasa? 30123456", "falta_aceptar"],
    ["no sé si acepto, 30123456", "falta_aceptar"],
    ["si me rechazan me queda en el veraz? 30123456", "falta_aceptar"],
    ["acepto", "falta_dni"],
    ["acepto, quiero financiar 20.000.000", "falta_dni"],
    ["acepto 2994481234", "falta_dni"],
    ["acepto 30123456 y mi señora 31222333", "dni_dudoso"],
    ["no", "rechaza"],
    ["no acepto, 30123456", "rechaza"],
    ["por ahora no gracias", "rechaza"],
    ["¿tienen otro color?", "sin_respuesta"],
  ])("no alcanza: %s → %s", (r, tipo) => expect(pidiendo(r).tipo).toBe(tipo));

  it("lo que escribió antes de leer el texto no cuenta", () => {
    expect(leerConsentimiento([m("inbound", "acepto todo, 30123456")], TEXTO).tipo).toBe("sin_pedir");
    expect(leerConsentimiento([m("inbound", "acepto 30123456"), m("outbound", TEXTO)], TEXTO).tipo).toBe("sin_respuesta");
  });

  it("con otras palabras no es el texto; partido en dos mensajes, sí", () => {
    expect(leerConsentimiento([m("outbound", "¿Me autorizás? Pasame el DNI"), m("inbound", "acepto 30123456")], TEXTO).tipo).toBe("sin_pedir");
    const [a, b] = TEXTO.split("\n");
    expect(leerConsentimiento([m("outbound", a!), m("outbound", b!), m("inbound", "acepto 30123456")], TEXTO).tipo).toBe("completo");
  });

  it("si corrige el DNI, vale el último", () => {
    const r = pidiendo("acepto 30123456", "perdón, es 30123465");
    expect(r.tipo === "completo" && leerDnis(r.dni.body!)).toEqual(["30123465"]);
  });
});

describe("leerDnis", () => {
  it.each([
    ["mi dni 30.123.456", ["30123456"]],
    ["20301234563", ["30123456"]],
    ["20-30123456-9", []],
    ["$20.123.456", []],
    ["20.123.456 pesos", []],
    ["20.000.000", []],
    ["dni 30.100.000", ["30100000"]],
    ["4481234", []],
    ["+5492994481234", []],
    ["30123456 / 30.123.456", ["30123456"]],
  ])("%s", (texto, esperado) => expect(leerDnis(texto)).toEqual(esperado));
});
