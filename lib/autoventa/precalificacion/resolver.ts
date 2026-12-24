/**
 * El resultado de una precalificación — fork AutoVenta (migration 9916).
 *
 * ESTE ES EL PUNTO DE AUTOMATIZACIÓN. Hoy lo llama la ruta con lo que cargó el
 * vendedor. Cuando Decreditos autorice pedir la resolución por sistema, quien la
 * pida llama a `aplicarCambio` con el mismo `resultado`: el mensaje al cliente,
 * el aviso y el registro ya salen de acá.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { sendMessageHandler } from "@/app/api/v1/messages/_handler";
import type { Actor } from "@/lib/api/handlers/types";
import { audit } from "@/lib/audit";
import { cerrarAvisoDePrecalificacion } from "@/lib/autoventa/avisos-de-financiacion";
import type { Idioma } from "@/lib/i18n/idiomas";
import { emitLeadActivity } from "@/lib/leads/activity-emitter";
import { logger } from "@/lib/logger";

import { mensajeDelResultado, sigueAbierta, type CambioDePrecalificacion, type ResultadoDePrecalificacion } from "./resultado";

export type Envio = "enviado" | "en_cola" | "fallo" | "sin_mensaje";
export type Aplicado = { ok: true; envio: Envio } | { ok: false; codigo: "no_encontrada" | "ya_cerrada" | "nada_que_reenviar" };

interface Fila {
  id: string;
  estado: string;
  resultado: ResultadoDePrecalificacion | null;
  conversation_id: string | null;
  resultado_message_id: string | null;
  cotizacion_id: string | null;
}

const ACTIVIDAD: Record<ResultadoDePrecalificacion, string> = {
  pre_aprobada: "Crédito pre-aprobado por la financiera",
  requiere_analisis: "La financiera tiene que analizar el crédito",
  requiere_garante: "La financiera pide un garante",
  no_aprobada: "Crédito no aprobado. No se le mandó ningún mensaje al cliente",
};

export async function aplicarCambio(
  db: SupabaseClient,
  c: {
    organizationId: string;
    leadId: string;
    contactId: string | null;
    precalificacionId: string;
    cambio: CambioDePrecalificacion;
    actor: Actor;
    requestId: string;
    idioma?: Idioma;
  },
): Promise<Aplicado> {
  const { data, error } = await db
    .from("autoventa_precalificaciones")
    .select("id, estado, resultado, conversation_id, resultado_message_id, cotizacion_id")
    .eq("organization_id", c.organizationId)
    .eq("lead_id", c.leadId)
    .eq("id", c.precalificacionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const fila = data as Fila | null;
  if (!fila) return { ok: false, codigo: "no_encontrada" };

  if (c.cambio.accion === "reenviar") {
    if (!fila.resultado || fila.estado !== "resuelta" || !(await falloElEnvio(db, c.organizationId, fila))) {
      return { ok: false, codigo: "nada_que_reenviar" };
    }
    return { ok: true, envio: await avisarAlCliente(db, c, fila, fila.resultado) };
  }

  const resultado = c.cambio.accion === "resolver" ? c.cambio.resultado : null;
  if (!sigueAbierta(fila) || (resultado !== null && resultado === fila.resultado)) return { ok: false, codigo: "ya_cerrada" };

  // Compara con lo leído: dos personas cargando a la vez no le mandan dos mensajes al cliente.
  const cambio = resultado
    ? {
        estado: "resuelta",
        resultado,
        resuelta_por: c.actor.type === "user" ? c.actor.id : null,
        resuelta_en: new Date().toISOString(),
        resultado_message_id: null,
      }
    : { estado: "cancelada" };
  let escribir = db
    .from("autoventa_precalificaciones")
    .update(cambio)
    .eq("organization_id", c.organizationId)
    .eq("id", fila.id)
    .eq("estado", fila.estado);
  if (fila.resultado) escribir = escribir.eq("resultado", fila.resultado);
  const { data: escritas, error: errorAlEscribir } = await escribir.select("id");
  if (errorAlEscribir) throw new Error(errorAlEscribir.message);
  if (((escritas ?? []) as unknown[]).length === 0) return { ok: false, codigo: "ya_cerrada" };

  const envio = resultado ? await avisarAlCliente(db, c, fila, resultado) : "sin_mensaje";
  const errorDelAviso = await cerrarAvisoDePrecalificacion(db, c.organizationId, c.leadId);
  if (errorDelAviso) logger.warn("[autoventa/precalificacion] el aviso quedó abierto", { erro: errorDelAviso });
  await audit({
    action: resultado ? "autoventa_precalificacion.resolved" : "autoventa_precalificacion.cancelled",
    actorUserId: c.actor.type === "user" ? c.actor.id : null,
    organizationId: c.organizationId,
    resourceType: "autoventa_precalificaciones",
    resourceId: fila.id,
    requestId: c.requestId,
    metadata: { lead_id: c.leadId, ...(resultado ? { resultado, envio } : {}) },
  });
  void emitLeadActivity(db, {
    organizationId: c.organizationId,
    leadId: c.leadId,
    contactId: c.contactId,
    type: "lead_edited",
    sourceModule: "autoventa/precalificacion",
    sourceId: fila.id,
    actor: c.actor,
    reason: resultado ? ACTIVIDAD[resultado] : "Precalificación cancelada",
    payload: { precalificacion_id: fila.id, ...(resultado ? { resultado } : {}) },
  }).catch(() => null);
  return { ok: true, envio };
}

async function falloElEnvio(db: SupabaseClient, organizationId: string, fila: Fila): Promise<boolean> {
  if (!fila.resultado || mensajeDelResultado(fila.resultado, null) === null) return false;
  if (!fila.resultado_message_id) return true;
  const { data, error } = await db
    .from("messages")
    .select("status")
    .eq("organization_id", organizationId)
    .eq("id", fila.resultado_message_id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { status?: string } | null)?.status === "failed";
}

/** El resultado ya está guardado: que no salga el mensaje no lo deshace, se reenvía desde la pantalla. */
async function avisarAlCliente(
  db: SupabaseClient,
  c: { organizationId: string; actor: Actor; requestId: string; idioma?: Idioma },
  fila: Fila,
  resultado: ResultadoDePrecalificacion,
): Promise<Envio> {
  if (mensajeDelResultado(resultado, null) === null) return "sin_mensaje";
  if (!fila.conversation_id) return "fallo";
  const { data: cotizacion } = fila.cotizacion_id
    ? await db
        .from("autoventa_cotizaciones")
        .select("unidad")
        .eq("organization_id", c.organizationId)
        .eq("id", fila.cotizacion_id)
        .maybeSingle()
    : { data: null };
  try {
    const mensaje = await sendMessageHandler(
      db,
      { organization_id: c.organizationId, actor: c.actor, requestId: c.requestId, idioma: c.idioma },
      {
        conversation_id: fila.conversation_id,
        type: "text",
        body: mensajeDelResultado(resultado, (cotizacion as { unidad?: string } | null)?.unidad ?? null)!,
      },
    );
    const { error } = await db
      .from("autoventa_precalificaciones")
      .update({ resultado_message_id: mensaje.id })
      .eq("organization_id", c.organizationId)
      .eq("id", fila.id);
    if (error) logger.error("[autoventa/precalificacion] no se guardó el mensaje enviado", { erro: error.message });
    return mensaje.status === "failed" ? "fallo" : mensaje.status === "queued" ? "en_cola" : "enviado";
  } catch (err) {
    logger.error("[autoventa/precalificacion] no salió el mensaje del resultado", { erro: String(err), id: fila.id });
    return "fallo";
  }
}
