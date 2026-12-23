/**
 * EL AVISO DE TRANSFERENCIA LE LLEGA AL VENDEDOR.
 *
 * Con "Quién recibe los avisos" en "Quien está a cargo de la conversación", los
 * avisos de caso y de propuesta ya iban a la persona responsable. El de
 * transferencia ("una conversación necesita atención") seguía yendo siempre al
 * número de la empresa. Este módulo tiene las dos piezas que le faltaban; quién
 * recibe lo decide la misma regla de los otros avisos (`resolverDestinoDoAviso`).
 *
 * 1. La espera: la transferencia y el reparto salen casi al mismo tiempo. Sin
 *    esperar, el aviso se envía antes de que la conversación tenga dueño.
 * 2. El eco: WhatsApp devuelve una copia de cada mensaje enviado. La del aviso a
 *    un vendedor crearía un contacto y una conversación con el propio vendedor,
 *    y esa conversación entraría al reparto.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { phoneLookupVariants } from "@/lib/channels/phone-variants";

/** Tope de la espera. Vencido, el aviso sale con lo que haya. */
export const ESPERA_POR_EL_VENDEDOR_MS = 3 * 60 * 1000;
export const REINTENTO_POR_EL_VENDEDOR_MS = 15 * 1000;

/**
 * ¿La conversación no tiene dueño y su pedido de reparto sigue en la cola?
 *
 * Con el reparto manual no queda pedido en la cola, así que el aviso no espera.
 * Una lectura que falla lanza error: el evento se reintenta, como en el resto de
 * la persistencia de este aviso.
 */
export async function repartoEnCurso(
  admin: SupabaseClient,
  organizationId: string,
  conversationId: string,
): Promise<boolean> {
  const conversa = await admin
    .from("conversations")
    .select("assigned_to_user_id")
    .eq("organization_id", organizationId)
    .eq("id", conversationId)
    .maybeSingle();
  if (conversa.error) throw new Error("aviso_handoff_reparto_indisponible");
  if (!conversa.data || conversa.data.assigned_to_user_id) return false;

  const pedido = await admin
    .from("event_log")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("entity_id", conversationId)
    .eq("event_type", "conversation.routing_requested")
    .in("status", ["pending", "processing"])
    .limit(1)
    .maybeSingle();
  if (pedido.error) throw new Error("aviso_handoff_reparto_indisponible");
  return pedido.data !== null;
}

/** Los enlaces al CRM que llevan los avisos de transferencia, caso y propuesta. */
const ENLACE_DE_AVISO =
  /https?:\/\/[^\s/]{1,255}\/app\/(?:inbox\?id=|ai\/cases\?caso=|proposals\/|leads\/)[0-9a-f-]{36}/i;

/**
 * ¿Este mensaje SALIENTE es la copia de un aviso enviado a alguien del equipo?
 *
 * Se piden las dos cosas, número del equipo y enlace al CRM, porque un vendedor
 * también puede ser cliente: lo que se le escribe como cliente tiene que seguir
 * entrando a su conversación.
 */
export function esEcoDeAvisoAlEquipo(
  telefono: string | null,
  texto: string | null | undefined,
  whatsappsDelEquipo: readonly (string | null)[] | null | undefined,
): boolean {
  if (!telefono || !texto || !ENLACE_DE_AVISO.test(texto)) return false;
  return (whatsappsDelEquipo ?? []).some(
    (numero) => !!numero && phoneLookupVariants(numero).includes(telefono),
  );
}
