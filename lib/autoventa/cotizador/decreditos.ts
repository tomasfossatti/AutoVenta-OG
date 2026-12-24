/**
 * El formato de la web de agencias de Decreditos — fork AutoVenta.
 *
 * Solo lectura de respuestas, sin red y sin credenciales. Sale de lo observado
 * el 24/12/2026 en el simulador; no es una API publicada y puede cambiar sin
 * aviso. Por eso cada respuesta se valida y, si no tiene la forma esperada, se
 * falla en vez de adivinar.
 */
import { z } from "zod";

import type { CuotaDePlazo, Modelo } from "./fuente";

const modelosSchema = z.array(
  z.object({
    codia: z.number().int().positive(),
    description: z.string().min(1),
    brand: z.object({ name: z.string().min(1) }),
  }),
);

/** `select-models`: la búsqueda devuelve muchos modelos, no solo el pedido. */
export function leerModelos(cuerpo: unknown): Modelo[] {
  return modelosSchema.parse(cuerpo).map((m) => ({
    codia: m.codia,
    marca: m.brand.name,
    descripcion: m.description.trim(),
  }));
}

/** `price-models`: un número escrito como texto, por ejemplo `"51100000"`. */
export function leerValor(cuerpo: unknown): number {
  return z.string().regex(/^[1-9]\d*$/).transform(Number).parse(cuerpo);
}

const grillaSchema = z.array(
  z.object({
    Tipo: z.string(),
    Cuotas: z.array(
      z.object({
        plazo: z.number().int().positive(),
        cuotas: z.array(z.object({ cuota: z.number().positive() })).min(1),
      }),
    ),
  }),
);

/**
 * `grid-cuotas`. Solo el crédito tradicional: el UVA devuelve nada más que la
 * primera cuota y no se le informa al cliente como si fuera fija.
 */
export function leerCuotasTradicionales(cuerpo: unknown): CuotaDePlazo[] {
  const bloque = grillaSchema.parse(cuerpo).find((b) => b.Tipo === "Tradicional");
  return (bloque?.Cuotas ?? []).map((p) => ({ plazo: p.plazo, cuotas: p.cuotas.map((c) => c.cuota) }));
}
