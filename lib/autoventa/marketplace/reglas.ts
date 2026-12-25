/**
 * Las reglas de la cola del Marketplace (fork AutoVenta, migración 9918).
 *
 * Qué estados hay, a cuál se puede pasar y en qué grupo de la pantalla cae cada
 * unidad. Es puro: lo usan las rutas, la pantalla y las pruebas.
 */
import { z } from "zod";

import { CARROCERIAS, COMBUSTIBLES, TRANSMISIONES } from "@/lib/catalogo/vehiculo";

export const ESTADOS = ["pendiente", "en_revision", "publicada", "rechazada", "dada_de_baja"] as const;
export type EstadoEnMarketplace = (typeof ESTADOS)[number];

/** Lo que el vendedor puede registrar después de publicar. La baja va por su propia ruta. */
export const RESULTADOS = ["en_revision", "publicada", "rechazada"] as const;
export type Resultado = (typeof RESULTADOS)[number];

export const ENCUADRES = ["arriba", "centro", "abajo"] as const;
export type Encuadre = (typeof ENCUADRES)[number];
export const LUCES = ["original", "suave"] as const;
export type Luz = (typeof LUCES)[number];

/** Está en Facebook o esperando que Facebook la apruebe. */
export function estaEnFacebook(estado: EstadoEnMarketplace | null): boolean {
  return estado === "en_revision" || estado === "publicada";
}

/** `disponible` es: existe, está activa y su ficha dice disponible. */
export type Grupo = "baja" | "publicar" | "publicadas";

/**
 * "Por dar de baja" se calcula acá y nunca se guarda: es una publicación viva de
 * una unidad que ya no está disponible. `null` es que no va en ninguna lista.
 */
export function grupoDe(estado: EstadoEnMarketplace | null, disponible: boolean): Grupo | null {
  if (estaEnFacebook(estado)) return disponible ? "publicadas" : "baja";
  return disponible && estado !== "dada_de_baja" ? "publicar" : null;
}

/**
 * Registrar por primera vez exige la unidad disponible y completa. Una que ya
 * está en Facebook se puede seguir actualizando aunque se haya vendido.
 */
export function sePuedeRegistrar(
  estado: EstadoEnMarketplace | null,
  unidad: { disponible: boolean; faltanObligatorios: boolean },
): boolean {
  if (estado === "dada_de_baja") return false;
  return estaEnFacebook(estado) || (unidad.disponible && !unidad.faltanObligatorios);
}

/** El mismo criterio que el CHECK de la 9918: https y un dominio de Facebook. */
export function linkDeFacebook(entrada: string): string | null {
  let url: URL;
  try {
    url = new URL(entrada.trim());
  } catch {
    return null;
  }
  const deFacebook = url.hostname === "facebook.com" || url.hostname.endsWith(".facebook.com");
  if (url.protocol !== "https:" || !deFacebook || url.port || url.username || url.password) return null;
  return url.href.length <= 500 ? url.href : null;
}

const vacioComoNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const version = z.string().min(1).max(64).nullable();

/** Lo que recibe el PATCH de una unidad. `updated_at` es el que la persona tenía en pantalla. */
export const esquemaDeCambio = z.discriminatedUnion("accion", [
  z
    .object({
      accion: z.literal("preparar"),
      updated_at: version,
      /** `null` vuelve al texto automático. */
      descripcion: z.preprocess(vacioComoNull, z.string().trim().max(4000).nullable()).optional(),
      portada: z
        .object({ foto: z.string().max(300).nullable(), encuadre: z.enum(ENCUADRES), luz: z.enum(LUCES) })
        .strict()
        .optional(),
    })
    .strict(),
  z
    .object({
      accion: z.literal("completar"),
      carroceria: z.enum(CARROCERIAS).optional(),
      combustible: z.enum(COMBUSTIBLES).optional(),
      transmision: z.enum(TRANSMISIONES).optional(),
    })
    .strict(),
  z
    .object({
      accion: z.literal("registrar"),
      updated_at: version,
      estado: z.enum(RESULTADOS),
      perfil: z.string().trim().min(1).max(120),
      link: z.preprocess(
        vacioComoNull,
        z
          .string()
          .max(500)
          .transform((v, ctx) => {
            const link = linkDeFacebook(v);
            if (link) return link;
            ctx.addIssue({ code: "custom", message: "link_invalido" });
            return z.NEVER;
          })
          .nullable()
          .optional(),
      ),
      motivo: z.preprocess(vacioComoNull, z.string().trim().max(500).nullable().optional()),
    })
    .strict(),
]);
export type Cambio = z.infer<typeof esquemaDeCambio>;

export const esquemaDeBaja = z.object({ id: z.string().uuid(), updated_at: z.string().min(1).max(64) }).strict();
