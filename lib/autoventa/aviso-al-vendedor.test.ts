import { describe, expect, it } from "vitest";

import { esEcoDeAvisoAlEquipo } from "@/lib/autoventa/aviso-al-vendedor";
import { textoDoAvisoHandoff } from "@/lib/escalacao/aviso-de-handoff";

const CONV = "20000000-0000-4000-8000-000000000002";
const LUCAS = "+5492990000001";
const AVISO = textoDoAvisoHandoff("https://crm.ejemplo.test", CONV, { idioma: "es" })!;

describe("esEcoDeAvisoAlEquipo", () => {
  it("reconoce los enlaces de los tres avisos", () => {
    for (const ruta of [`inbox?id=${CONV}`, `ai/cases?caso=${CONV}`, `proposals/${CONV}`, `leads/${CONV}`]) {
      expect(esEcoDeAvisoAlEquipo(LUCAS, `Abrir: https://crm.ejemplo.test/app/${ruta}`, [LUCAS]), ruta).toBe(true);
    }
  });

  it("pide las dos cosas: número del equipo y enlace al CRM", () => {
    expect(esEcoDeAvisoAlEquipo(LUCAS, "Te paso el precio de la Amarok", [LUCAS])).toBe(false);
    expect(esEcoDeAvisoAlEquipo("+5492995555555", AVISO, [LUCAS])).toBe(false);
    expect(esEcoDeAvisoAlEquipo(LUCAS, AVISO, null)).toBe(false);
    expect(esEcoDeAvisoAlEquipo(null, AVISO, [LUCAS])).toBe(false);
  });
});
