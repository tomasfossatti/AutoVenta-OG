import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { fichaDelVehiculoSchema, fichaParaOAgente, guardarFicha, type FichaGuardada } from "./vehiculo";

/** FORK AUTOVENTA (migration 9914): el monto puede ser el total o solo la entrega. */
const guardada: FichaGuardada = {
  product_id: "p", condicion: "usado", modelo: "Hilux", version: null, anio: 2021, kilometros: 62000,
  combustible: "diesel", transmision: "manual", color: null, carroceria: null, estado: "disponible", tipo_de_precio: "total",
  codia: null, codia_para: null,
};
const base = { condicion: "usado", estado: "disponible" };

function captura() {
  const filas: Record<string, unknown>[] = [];
  const db = { from: () => ({ upsert: async (f: Record<string, unknown>) => (filas.push(f), { error: null }) }) };
  return { db: db as unknown as SupabaseClient, filas };
}

describe("tipo de precio de la unidad", () => {
  it("el agente recibe el aviso cuando el monto es la entrega, y nada nuevo cuando es el total", () => {
    const entrega = fichaParaOAgente({ ...guardada, tipo_de_precio: "entrega" });
    expect(entrega.tipo_de_precio).toBe("entrega");
    expect(String(entrega.aviso_sobre_o_preco)).toMatch(/ENTREGA/);
    expect(fichaParaOAgente(guardada)).not.toHaveProperty("tipo_de_precio");
  });

  it("quien no manda el tipo (la planilla, la carga por fotos) no pisa el que había", async () => {
    const { db, filas } = captura();
    await guardarFicha(db, "org", "p", fichaDelVehiculoSchema.parse(base));
    await guardarFicha(db, "org", "p", fichaDelVehiculoSchema.parse({ ...base, tipo_de_precio: "entrega" }));
    expect(filas[0]).not.toHaveProperty("tipo_de_precio");
    expect(filas[1]).toMatchObject({ tipo_de_precio: "entrega" });
  });

  it("rechaza un tipo que no existe", () => {
    expect(fichaDelVehiculoSchema.safeParse({ ...base, tipo_de_precio: "cuota" }).success).toBe(false);
  });
});
