/**
 * El bloque de la VISITA en el aviso de agendamiento (fork AutoVenta).
 *
 * El aviso del original (`lib/agenda/texto-do-aviso-de-agendamento.ts`) dice
 * quién, qué, cuándo, con quién y de dónde vino. Para preparar una visita a la
 * concesionaria el vendedor necesita además qué auto quiere el cliente, cómo
 * piensa pagar y qué usado entrega. Esos datos viven en la operación del
 * embudo "Ventas" (`crm_leads.custom_fields`: `auto_de_interes` y
 * `forma_de_pago`, migración 9906; `usado_*`, migración 9904), y el agente los
 * completa con lo que contó el cliente.
 *
 * Dos piezas:
 *   - `montarBloqueDeLaVisita` es pura: con los campos arma las líneas, y sin
 *     ningún dato devuelve `null` para que el aviso quede igual que antes.
 *   - `cargarBloqueDeLaVisita` busca la operación del turno por el vínculo
 *     (`crm_lead_links`, `target_kind='appointment'`, el mismo que usa
 *     `lib/agenda/negocios-do-compromisso.ts`) y nunca lanza: si la lectura
 *     falla, el aviso sale sin el bloque.
 *
 * Lo que NO entra: precio, monto de seña ni datos del contacto. El aviso llega
 * a un WhatsApp que puede leer cualquiera que esté cerca del celular.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { ALVO_DE_VINCULO_DO_AGENDAMENTO } from "@/lib/agenda/tipos";
import { logger } from "@/lib/logger";

/** Los campos de la operación que lee el bloque, tal como vienen del jsonb. */
export type CamposDeLaVisita = Record<string, unknown>;

const ROTULO_DE_PAGO: Record<string, string> = {
  contado: "contado",
  financiado: "financiado",
  otro: "otro",
};

/** Mismo tope que `curto()` del aviso original: una línea, sin párrafos. */
const TOPE = 60;

function texto(v: unknown, tope = TOPE): string | null {
  if (typeof v !== "string") return null;
  const limpio = v.replace(/\s+/g, " ").trim();
  if (limpio === "") return null;
  return limpio.length > tope ? `${limpio.slice(0, tope - 1)}…` : limpio;
}

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v === "string") {
    const limpio = v.replace(/[.\s]/g, "").replace(",", ".");
    if (limpio === "") return null;
    const n = Number(limpio);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

function verdadero(v: unknown): boolean {
  return v === true || v === "true";
}

function lineaDelUsado(c: CamposDeLaVisita): string | null {
  if (!verdadero(c.usado_entrega)) return null;
  const anio = numero(c.usado_anio);
  const descripcion = [texto(c.usado_marca, 30), texto(c.usado_modelo, 40), anio !== null ? String(Math.trunc(anio)) : null]
    .filter((p): p is string => p !== null)
    .join(" ");
  const km = numero(c.usado_kilometros);
  const kilometros = km !== null ? `${new Intl.NumberFormat("es-AR").format(Math.trunc(km))} km` : null;
  if (!descripcion && !kilometros) return "Usado: entrega uno (faltan los datos)";
  return `Usado: ${[descripcion, kilometros].filter(Boolean).join(", ")}`;
}

/** Las líneas de la visita, o `null` si la operación no tiene ninguno de los datos. */
export function montarBloqueDeLaVisita(campos: CamposDeLaVisita | null | undefined): string | null {
  if (!campos || typeof campos !== "object") return null;
  const lineas: string[] = [];

  const auto = texto(campos.auto_de_interes);
  if (auto) lineas.push(`Auto de interés: ${auto}`);

  const pago = texto(campos.forma_de_pago, 30);
  if (pago) lineas.push(`Forma de pago: ${ROTULO_DE_PAGO[pago.toLowerCase()] ?? pago}`);

  const usado = lineaDelUsado(campos);
  if (usado) lineas.push(usado);

  return lineas.length > 0 ? lineas.join("\n") : null;
}

/** Cuántos vínculos se miran: un turno con más de una operación es raro. */
const VINCULOS_LEIDOS = 5;

/**
 * El bloque de la visita del turno, o `null`. Toma la operación vinculada más
 * reciente que tenga algún dato. `organization_id` va en las dos consultas: el
 * cliente es service role y la RLS no filtra.
 */
export async function cargarBloqueDeLaVisita(
  db: SupabaseClient,
  organizationId: string,
  appointmentId: string,
): Promise<string | null> {
  try {
    const { data: vinculos, error: errorVinculos } = await db
      .from("crm_lead_links")
      .select("lead_id")
      .eq("organization_id", organizationId)
      .eq("target_kind", ALVO_DE_VINCULO_DO_AGENDAMENTO)
      .eq("target_id", appointmentId)
      .order("created_at", { ascending: false })
      .limit(VINCULOS_LEIDOS);
    if (errorVinculos) throw new Error(errorVinculos.message);

    const ids = (vinculos ?? [])
      .map((v) => (v as { lead_id?: unknown }).lead_id)
      .filter((id): id is string => typeof id === "string" && id !== "");
    if (ids.length === 0) return null;

    const { data: operaciones, error: errorOperaciones } = await db
      .from("crm_leads")
      .select("id, custom_fields")
      .eq("organization_id", organizationId)
      .in("id", ids);
    if (errorOperaciones) throw new Error(errorOperaciones.message);

    const porId = new Map(
      (operaciones ?? []).map((o) => {
        const fila = o as { id: string; custom_fields?: unknown };
        return [fila.id, fila.custom_fields as CamposDeLaVisita | null];
      }),
    );
    for (const id of ids) {
      const bloque = montarBloqueDeLaVisita(porId.get(id));
      if (bloque) return bloque;
    }
    return null;
  } catch (err) {
    logger.warn("[autoventa] no se pudo leer la operación del turno para el aviso", {
      organization_id: organizationId,
      appointment_id: appointmentId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
