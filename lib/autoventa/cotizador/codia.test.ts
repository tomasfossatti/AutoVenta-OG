import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { fichaDelVehiculoSchema, guardarFicha } from "@/lib/catalogo/vehiculo";

import { codiaVigente, firmaDeCodia } from "./codia";

const STRADA = { marca: "Fiat", modelo: "Strada", version: "Volcano CD CVT", anio: 2026, condicion: "0km" };
const guardado = (origen: "manual" | "simulado" | "decreditos") => ({ codia: 170871, codia_para: firmaDeCodia(origen, STRADA) });

describe("el código guardado en la unidad (migration 9915)", () => {
  it("vale mientras la unidad no cambie; mayúsculas y espacios no cuentan", () => {
    expect(codiaVigente(guardado("decreditos"), STRADA, "decreditos")).toBe(170871);
    expect(codiaVigente(guardado("manual"), { ...STRADA, marca: " FIAT", version: "volcano  cd cvt" }, "decreditos")).toBe(170871);
  });

  it.each([{ marca: "Ford" }, { modelo: "Toro" }, { version: "Freedom" }, { anio: 2025 }, { condicion: "usado" }])(
    "deja de valer si cambia %o",
    (cambio) => expect(codiaVigente(guardado("manual"), { ...STRADA, ...cambio }, "decreditos")).toBeNull(),
  );

  it("un código de la fuente simulada nunca llega a la financiera, ni al revés", () => {
    expect(codiaVigente(guardado("simulado"), STRADA, "decreditos")).toBeNull();
    expect(codiaVigente(guardado("manual"), STRADA, "simulado")).toBeNull();
  });
});

describe("cargarlo a mano en la ficha", () => {
  const base = { condicion: "0km", estado: "disponible", modelo: "Strada", version: "Volcano CD CVT", anio: 2026 };
  const guardar = async (ficha: Record<string, unknown>) => {
    const filas: Record<string, unknown>[] = [];
    const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: async () => ({ data: { marca: "Fiat" }, error: null }) };
    const db = { from: (t: string) => (t === "catalog_products" ? consulta : { upsert: async (f: Record<string, unknown>) => (filas.push(f), { error: null }) }) };
    expect(await guardarFicha(db as unknown as SupabaseClient, "org", "p", fichaDelVehiculoSchema.parse({ ...base, ...ficha }))).toEqual({ ok: true });
    return filas[0]!;
  };

  it("queda firmado con los datos de la unidad", async () => {
    expect(await guardar({ codia: 170871 })).toMatchObject(guardado("manual"));
  });

  it("sin mandarlo no se toca, y vacío se borra", async () => {
    expect(await guardar({})).not.toHaveProperty("codia");
    expect(await guardar({ codia: null })).toMatchObject({ codia: null, codia_para: null });
  });
});
