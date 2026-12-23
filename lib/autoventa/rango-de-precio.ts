/**
 * FORK AUTOVENTA: LA BÚSQUEDA DEL STOCK POR RANGO DE PRECIO.
 *
 * El agente recomienda una unidad "en el rango de lo que buscaba" el cliente
 * (seguimiento del día 7). La búsqueda del catálogo (`crm_search_products`)
 * solo encontraba por texto, así que el modelo tenía que adivinar nombres y
 * filtrar a mano entre un máximo de 20 resultados. Acá vive el filtro: precio
 * mínimo, precio máximo y moneda, en unidades enteras como las dice el cliente
 * ("hasta 20 millones", "unos 15 mil dólares").
 *
 * La moneda es obligatoria en cuanto hay un precio: una agencia argentina tiene
 * usados en dólares y 0 km en pesos, y comparar 15.000 contra 15.000.000 sin
 * saber cuál es cuál ofrecería un auto de otro presupuesto. No hay conversión
 * de moneda: el stock en la otra moneda queda afuera del rango.
 */
import { z } from "zod";

import { formatCents } from "@/lib/money";

/**
 * Los campos que la herramienta suma a su entrada. Sin `.transform()`: este shape se
 * convierte a JSON Schema para la pantalla de capacidades, y un transform no se puede
 * describir. La moneda pasa a mayúsculas en `leerRangoDePrecio`.
 */
export const rangoDePrecioInputShape = {
  precio_min: z
    .number()
    .nonnegative()
    .optional()
    .describe("mínimo en unidades de la moneda (20000000 = 20 millones)"),
  precio_max: z
    .number()
    .positive()
    .optional()
    .describe("máximo en unidades de la moneda"),
  moneda: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/)
    .optional()
    .describe("ARS o USD; obligatoria con precio"),
};

export interface RangoDePrecio {
  minCents: number | null;
  maxCents: number | null;
  moneda: string;
}

export type LecturaDelRango =
  | { tipo: "sin_rango" }
  | { tipo: "rango"; rango: RangoDePrecio }
  | { tipo: "invalido"; mensagem: string };

/** Unidades enteras a centavos: ARS y USD tienen dos decimales, como guarda `catalog_products`. */
const aCentavos = (valor: number) => Math.round(valor * 100);

export function leerRangoDePrecio(input: {
  precio_min?: number;
  precio_max?: number;
  moneda?: string;
}): LecturaDelRango {
  const { precio_min: min, precio_max: max, moneda } = input;
  const hayPrecio = min !== undefined || max !== undefined;
  if (!hayPrecio && moneda === undefined) return { tipo: "sin_rango" };
  if (moneda === undefined) {
    return {
      tipo: "invalido",
      mensagem:
        "para buscar por precio indicá la moneda (ARS o USD). El stock puede tener precios en pesos " +
        "y en dólares, y sin la moneda el rango no se puede comparar. Repetí la búsqueda con `moneda`.",
    };
  }
  if (min !== undefined && max !== undefined && min > max) {
    return {
      tipo: "invalido",
      mensagem: "el precio mínimo es mayor que el máximo. Repetí la búsqueda con el rango en orden.",
    };
  }
  return {
    tipo: "rango",
    rango: {
      minCents: min === undefined ? null : aCentavos(min),
      maxCents: max === undefined ? null : aCentavos(max),
      moneda: moneda.toUpperCase(),
    },
  };
}

export function dentroDelRango(producto: { preco_cents: number; moeda: string }, rango: RangoDePrecio): boolean {
  if (producto.moeda.toUpperCase() !== rango.moneda) return false;
  if (rango.minCents !== null && producto.preco_cents < rango.minCents) return false;
  if (rango.maxCents !== null && producto.preco_cents > rango.maxCents) return false;
  return true;
}

/**
 * El precio de referencia para ordenar cuando la búsqueda es solo por rango:
 * el centro si hay dos bordes, el techo si solo hay techo (lo mejor que el
 * cliente puede pagar va primero) y el piso si solo hay piso. Solo moneda: null.
 */
function referencia(rango: RangoDePrecio): number | null {
  if (rango.minCents !== null && rango.maxCents !== null) return (rango.minCents + rango.maxCents) / 2;
  return rango.maxCents ?? rango.minCents;
}

/** Ordena por cercanía a la referencia del rango; sin referencia, del más barato al más caro. */
export function ordenarPorCercaniaAlRango<T extends { preco_cents: number; nome: string }>(
  productos: readonly T[],
  rango: RangoDePrecio,
): T[] {
  const ref = referencia(rango);
  const distancia = (p: T) => (ref === null ? p.preco_cents : Math.abs(p.preco_cents - ref));
  return [...productos].sort((a, b) => distancia(a) - distancia(b) || a.nome.localeCompare(b.nome));
}

/** El rango escrito como lo lee el agente: "entre $ 15.000.000,00 y $ 20.000.000,00". */
export function describirRango(rango: RangoDePrecio): string {
  const fmt = (c: number) => formatCents(c, rango.moneda);
  if (rango.minCents !== null && rango.maxCents !== null) return `entre ${fmt(rango.minCents)} y ${fmt(rango.maxCents)}`;
  if (rango.maxCents !== null) return `hasta ${fmt(rango.maxCents)}`;
  if (rango.minCents !== null) return `desde ${fmt(rango.minCents)}`;
  return `en ${rango.moneda}`;
}

/**
 * Lo que recibe el agente cuando el rango deja todo afuera. La conducta pedida
 * es la honesta: no estirar el rango por su cuenta ni inventar una unidad, y
 * preguntarle al cliente si puede moverse del presupuesto.
 */
export function mensajeFueraDelRango(rango: RangoDePrecio, varreduraParcial: boolean): string {
  const base =
    `no hay unidades ${describirRango(rango)} que coincidan con la búsqueda. ` +
    "No ofrezcas una unidad fuera de ese rango como si entrara: decile que en ese presupuesto no " +
    "tenemos algo ahora y preguntale si puede moverse un poco o si quiere que le avisemos.";
  return varreduraParcial
    ? `${base} Ojo: no se pudo revisar el stock completo, así que no afirmes que no existe; decí que lo confirmás con el equipo.`
    : base;
}
