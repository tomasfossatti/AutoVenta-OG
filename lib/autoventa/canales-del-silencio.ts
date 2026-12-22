/**
 * FORK AUTOVENTA: EL SEGUIMIENTO POR SILENCIO, POR CANAL.
 *
 * El gatilho de silencio (`lib/followup/silence-sweep.ts`) tomaba a todo
 * contacto callado de la organización, viniera de donde viniera. En una
 * concesionaria que atiende por WhatsApp, Instagram y Facebook eso no alcanza,
 * porque las redes de Meta solo dejan escribirle a alguien dentro de las 24
 * horas siguientes a su último mensaje. Medido en producción (22/12/2026): el
 * día 1 del seguimiento de 14 días sale a las 24 horas, y las inscripciones de
 * Instagram y Facebook se cancelaron todas con `messaging_window_closed`.
 *
 * `canales` (opcional) limita el flujo a los canales de la conversación que
 * produjo el silencio, la misma que el seguimiento va a usar para escribir.
 * Ausente o vacío, el gatilho toma todos los canales, como siempre.
 *
 * Canal desconocido con filtro puesto queda AFUERA: si no se sabe por dónde
 * habló el contacto, no se puede saber si la ventana sigue abierta.
 */
import { z } from "zod";
import { CANAIS_DE_CONVERSA, ehCanalDeConversa } from "@/lib/channels/canais-de-conversa";

/** Los canales que el editor ofrece, en el orden en que los muestra. */
export const CANALES_DEL_SILENCIO: readonly string[] = CANAIS_DE_CONVERSA;

const ROTULOS: Record<string, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  telegram: "Telegram",
};

/** El nombre del canal para la pantalla; un valor nuevo sin rótulo se muestra tal cual. */
export function rotuloDelCanal(canal: string): string {
  return ROTULOS[canal] ?? canal;
}

export const canalesDelSilencioSchema = z
  .array(
    z.string().refine(ehCanalDeConversa, {
      message: `canal desconocido: use ${CANAIS_DE_CONVERSA.join(", ")}`,
    }),
  )
  .max(CANAIS_DE_CONVERSA.length)
  .refine((canales) => new Set(canales).size === canales.length, { message: "canal repetido" })
  .optional();

/** ¿El contacto que habló por `canal` entra en un flujo limitado a `canales`? */
export function canalEntraEnElSilencio(
  canales: readonly string[] | undefined,
  canal: string | null | undefined,
): boolean {
  if (!canales || canales.length === 0) return true;
  if (typeof canal !== "string" || canal.length === 0) return false;
  return canales.includes(canal);
}

/** Los canales elegidos, en el orden del editor y sin repetidos. Vacío = todos (no viaja en el `trigger_config`). */
export function normalizarCanales(canales: readonly string[]): string[] {
  return CANALES_DEL_SILENCIO.filter((canal) => canales.includes(canal));
}
