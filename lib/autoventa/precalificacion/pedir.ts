/**
 * Dejar pedida una precalificación desde la conversación — fork AutoVenta (migration 9916).
 *
 * La consulta a la financiera la hace hoy un vendedor en la web de Decreditos y
 * carga el resultado con `aplicarCambio` (`./resolver.ts`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { pesos } from "@/lib/autoventa/cotizador/cotizar";
import { avisarPrecalificacion } from "@/lib/autoventa/avisos-de-financiacion";
import { HORAS_DE_VIGENCIA } from "@/lib/autoventa/cuotas-cotizadas";

import { leerConsentimiento, textoDeConsentimiento, type Lectura, type MensajeLeido } from "./consentimiento";
import { sigueAbierta } from "./resultado";

const DIAS_DEL_CONSENTIMIENTO = 7;
const MENSAJES_LEIDOS = 80;

export type Pedido =
  | { tipo: "pedida"; id: string; unidad: string; avisado: boolean }
  | { tipo: "ya_pedida" }
  | { tipo: "ya_pre_aprobada" }
  | { tipo: "la_sigue_un_vendedor" }
  | { tipo: "sin_cotizacion" }
  | { tipo: "falta"; lectura: Exclude<Lectura["tipo"], "completo">; texto: string };

const hace = (ms: number) => new Date(Date.now() - ms).toISOString();

export async function pedirPrecalificacion(
  db: SupabaseClient,
  p: { organizationId: string; leadId: string; contactId: string; fuente: string },
): Promise<Pedido> {
  const { data: previas, error: e1 } = await db
    .from("autoventa_precalificaciones")
    .select("estado, resultado, created_at")
    .eq("organization_id", p.organizationId)
    .eq("lead_id", p.leadId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (e1) throw new Error(e1.message);
  const previa = (previas as { estado: string; resultado: string | null; created_at: string }[] | null)?.[0];
  if (previa && sigueAbierta(previa)) return { tipo: "ya_pedida" };
  if (previa?.resultado === "pre_aprobada") return { tipo: "ya_pre_aprobada" };
  if (previa?.resultado === "no_aprobada") return { tipo: "la_sigue_un_vendedor" };

  const { data: cotizaciones, error: e2 } = await db
    .from("autoventa_cotizaciones")
    .select("id, unidad, monto_cents, cuotas")
    .eq("organization_id", p.organizationId)
    .eq("lead_id", p.leadId)
    .eq("fuente", p.fuente)
    .gte("created_at", hace(HORAS_DE_VIGENCIA * 3_600_000))
    .order("created_at", { ascending: false })
    .limit(10);
  if (e2) throw new Error(e2.message);
  const cotizacion = (cotizaciones as { id: string; unidad: string; monto_cents: number; cuotas: unknown[] }[] | null)?.find(
    (c) => c.cuotas.length > 0,
  );
  if (!cotizacion) return { tipo: "sin_cotizacion" };

  const { data: org, error: e3 } = await db.from("organizations").select("display_name").eq("id", p.organizationId).maybeSingle();
  if (e3) throw new Error(e3.message);
  const texto = textoDeConsentimiento((org as { display_name?: string | null } | null)?.display_name?.trim() || "la agencia");

  // Un consentimiento sirve para un solo pedido: el anterior a la última solicitud ya se usó.
  const desdeLimite = hace(DIAS_DEL_CONSENTIMIENTO * 86_400_000);
  const desde = previa && previa.created_at > desdeLimite ? previa.created_at : desdeLimite;
  const { data: mensajes, error: e4 } = await db
    .from("messages")
    .select("id, conversation_id, direction, body, status, created_at")
    .eq("organization_id", p.organizationId)
    .eq("contact_id", p.contactId)
    .neq("status", "failed")
    .gte("created_at", desde)
    .order("created_at", { ascending: false })
    .limit(MENSAJES_LEIDOS);
  if (e4) throw new Error(e4.message);
  const leidos = (mensajes ?? []) as (MensajeLeido & { conversation_id: string })[];
  // La respuesta vale en la misma conversación donde se le pidió.
  const conversacion = leidos.find((m) => m.direction === "inbound")?.conversation_id;
  const lectura = leerConsentimiento(leidos.filter((m) => m.conversation_id === conversacion).reverse(), texto);
  if (lectura.tipo !== "completo" || !conversacion) {
    return { tipo: "falta", lectura: lectura.tipo === "completo" ? "sin_pedir" : lectura.tipo, texto };
  }

  const { data: creada, error } = await db
    .from("autoventa_precalificaciones")
    .insert({
      organization_id: p.organizationId,
      lead_id: p.leadId,
      cotizacion_id: cotizacion.id,
      conversation_id: conversacion,
      dni_message_id: lectura.dni.id,
      consentimiento_message_id: lectura.consentimiento.id,
      consentimiento_texto: texto,
      consentimiento_en: lectura.consentimiento.created_at,
    })
    .select("id")
    .single();
  if (error?.code === "23505") return { tipo: "ya_pedida" };
  if (error) throw new Error(error.message);
  const avisado = await avisarPrecalificacion(
    db,
    p.organizationId,
    p.leadId,
    `${cotizacion.unidad}, financiando ${pesos(cotizacion.monto_cents / 100)}`,
  );
  return { tipo: "pedida", id: (creada as { id: string }).id, unidad: cotizacion.unidad, avisado };
}
