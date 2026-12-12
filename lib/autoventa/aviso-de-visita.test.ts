import { describe, expect, it, vi } from "vitest";

import { montarAvisoDeAgendamento, type AvisoDeAgendamento } from "@/lib/agenda/texto-do-aviso-de-agendamento";

import { cargarBloqueDeLaVisita, montarBloqueDeLaVisita } from "./aviso-de-visita";

describe("el bloque de la visita, armado con los campos de la operación", () => {
  it("sin ningún dato no hay bloque", () => {
    expect(montarBloqueDeLaVisita(null)).toBeNull();
    expect(montarBloqueDeLaVisita({})).toBeNull();
    expect(montarBloqueDeLaVisita({ auto_de_interes: "   ", forma_de_pago: "" })).toBeNull();
  });

  it("con todo: auto, forma de pago y usado con km en formato argentino", () => {
    expect(
      montarBloqueDeLaVisita({
        auto_de_interes: "Toyota Hilux SRV 2021",
        forma_de_pago: "financiado",
        usado_entrega: true,
        usado_marca: "VW",
        usado_modelo: "Gol Trend",
        usado_anio: 2015,
        usado_kilometros: 98000,
      }),
    ).toBe(["Auto de interés: Toyota Hilux SRV 2021", "Forma de pago: financiado", "Usado: VW Gol Trend 2015, 98.000 km"].join("\n"));
  });

  it("solo las líneas que tienen dato", () => {
    expect(montarBloqueDeLaVisita({ forma_de_pago: "contado" })).toBe("Forma de pago: contado");
    expect(montarBloqueDeLaVisita({ auto_de_interes: "Fiat Cronos" })).toBe("Auto de interés: Fiat Cronos");
  });

  it("el usado no aparece si el cliente no dijo que entrega uno, aunque haya datos viejos", () => {
    expect(montarBloqueDeLaVisita({ usado_entrega: false, usado_marca: "Ford", usado_modelo: "Ka" })).toBeNull();
    expect(montarBloqueDeLaVisita({ usado_marca: "Ford", usado_modelo: "Ka" })).toBeNull();
  });

  it("entrega usado pero todavía sin datos: el vendedor lo sabe igual", () => {
    expect(montarBloqueDeLaVisita({ usado_entrega: true })).toBe("Usado: entrega uno (faltan los datos)");
  });

  it("números guardados como texto se leen igual", () => {
    expect(
      montarBloqueDeLaVisita({ usado_entrega: "true", usado_marca: "Renault", usado_anio: "2018", usado_kilometros: "120.500" }),
    ).toBe("Usado: Renault 2018, 120.500 km");
  });

  it("un valor de pago que la agencia agregó se muestra tal cual", () => {
    expect(montarBloqueDeLaVisita({ forma_de_pago: "Plan de ahorro" })).toBe("Forma de pago: Plan de ahorro");
  });

  it("texto largo o con saltos de línea queda en una línea con tope", () => {
    const bloque = montarBloqueDeLaVisita({ auto_de_interes: `Toyota\nHilux ${"x".repeat(100)}` });
    expect(bloque).not.toContain("\n");
    expect(bloque!.length).toBeLessThanOrEqual("Auto de interés: ".length + 60);
    expect(bloque!.endsWith("…")).toBe(true);
  });
});

const base: AvisoDeAgendamento = {
  marca: "Agencia Demo",
  idioma: "es",
  evento: "appointment.created",
  cliente: "Juan Pérez",
  servico: "Visita o test drive",
  inicio: new Date("2026-12-15T17:30:00Z"),
  fuso: "America/Argentina/Buenos_Aires",
  profissional: null,
  origem: "ai",
};

describe("el enganche en el aviso del original", () => {
  it("sin bloque, el aviso queda igual byte a byte", () => {
    expect(montarAvisoDeAgendamento({ ...base, extra: null })).toBe(montarAvisoDeAgendamento(base));
  });

  it("con bloque, las líneas van antes del origen", () => {
    const aviso = montarAvisoDeAgendamento({ ...base, extra: "Auto de interés: Fiat Cronos\nForma de pago: contado" });
    const lineas = aviso.split("\n");
    const origen = lineas.findIndex((l) => l.startsWith("Origen") || l.startsWith("Origem"));
    expect(lineas.slice(origen - 2, origen)).toEqual(["Auto de interés: Fiat Cronos", "Forma de pago: contado"]);
  });
});

/** Un cliente falso con la forma mínima que usa `cargarBloqueDeLaVisita`. */
function dbFalso(tablas: Record<string, { data: unknown; error: { message: string } | null }>) {
  const filtros: Array<[string, string, unknown]> = [];
  const from = vi.fn((tabla: string) => {
    const resultado = tablas[tabla] ?? { data: [], error: null };
    const cadena = {
      select: () => cadena,
      eq: (col: string, val: unknown) => {
        filtros.push([tabla, col, val]);
        return cadena;
      },
      in: (col: string, val: unknown) => {
        filtros.push([tabla, col, val]);
        return Promise.resolve(resultado);
      },
      order: () => cadena,
      limit: () => Promise.resolve(resultado),
    };
    return cadena;
  });
  return { db: { from } as never, filtros };
}

describe("la lectura de la operación del turno", () => {
  it("filtra la organización en las dos consultas y toma la primera operación con datos", async () => {
    const { db, filtros } = dbFalso({
      crm_lead_links: { data: [{ lead_id: "l-vacio" }, { lead_id: "l-con-datos" }], error: null },
      crm_leads: {
        data: [
          { id: "l-con-datos", custom_fields: { forma_de_pago: "contado" } },
          { id: "l-vacio", custom_fields: {} },
        ],
        error: null,
      },
    });
    await expect(cargarBloqueDeLaVisita(db, "org-1", "ap-1")).resolves.toBe("Forma de pago: contado");
    expect(filtros).toContainEqual(["crm_lead_links", "organization_id", "org-1"]);
    expect(filtros).toContainEqual(["crm_lead_links", "target_kind", "appointment"]);
    expect(filtros).toContainEqual(["crm_lead_links", "target_id", "ap-1"]);
    expect(filtros).toContainEqual(["crm_leads", "organization_id", "org-1"]);
  });

  it("turno sin operación vinculada: sin bloque y sin consultar operaciones", async () => {
    const { db, filtros } = dbFalso({ crm_lead_links: { data: [], error: null } });
    await expect(cargarBloqueDeLaVisita(db, "org-1", "ap-1")).resolves.toBeNull();
    expect(filtros.some(([tabla]) => tabla === "crm_leads")).toBe(false);
  });

  it("si la lectura falla, devuelve null y no lanza: el aviso sale igual", async () => {
    const { db } = dbFalso({ crm_lead_links: { data: null, error: { message: "boom" } } });
    await expect(cargarBloqueDeLaVisita(db, "org-1", "ap-1")).resolves.toBeNull();
  });
});
