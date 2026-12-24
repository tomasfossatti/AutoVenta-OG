/**
 * GET /api/v1/leads/:id/financiacion — las cuotas cotizadas y las precalificaciones
 * de este negocio, de la más nueva a la más vieja.
 *
 * Fork AutoVenta (migrations 9915 y 9916). Solo con sesión, y sin el DNI: ese se
 * pide aparte y queda auditado (`./[precalificacionId]`).
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { mensajeDelResultado, type ResultadoDePrecalificacion } from "@/lib/autoventa/precalificacion/resultado";
import { traduzir } from "@/lib/i18n/dicionario";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface FilaDePrecalificacion {
  id: string;
  estado: string;
  resultado: ResultadoDePrecalificacion | null;
  conversation_id: string | null;
  cotizacion_id: string | null;
  consentimiento_en: string;
  resuelta_en: string | null;
  resultado_message_id: string | null;
  created_at: string;
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "crm_leads" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const { id: leadId } = await ctx.params;
  const organizationId = authz.org.orgId;
  const supabase = await createClient();

  const { data: lead } = await supabase
    .from("crm_leads")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return fail("not_found", t("Lead não encontrado."), 404, { requestId });

  const [cotizaciones, precalificaciones] = await Promise.all([
    supabase
      .from("autoventa_cotizaciones")
      .select("id, unidad, fuente, monto_cents, maximo_cents, cuotas, created_at")
      .eq("organization_id", organizationId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("autoventa_precalificaciones")
      .select("id, estado, resultado, conversation_id, cotizacion_id, consentimiento_en, resuelta_en, resultado_message_id, created_at")
      .eq("organization_id", organizationId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  const error = cotizaciones.error ?? precalificaciones.error;
  if (error) {
    logger.error("[autoventa/financiacion] no se pudo leer", { erro: error.message, requestId });
    return fail("internal_error", t("Não foi possível carregar o financiamento."), 500, { requestId });
  }

  const filas = (precalificaciones.data ?? []) as FilaDePrecalificacion[];
  const mensajes = filas.flatMap((f) => f.resultado_message_id ?? []);
  const { data: enviados } = mensajes.length
    ? await supabase.from("messages").select("id, status").eq("organization_id", organizationId).in("id", mensajes)
    : { data: [] };
  const estadoDelMensaje = new Map((enviados as { id: string; status: string }[] | null)?.map((m) => [m.id, m.status]));

  return ok(
    {
      cotizaciones: cotizaciones.data,
      precalificaciones: filas.map(({ resultado_message_id: mensaje, ...f }) => ({
        ...f,
        // Solo cuando se sabe: un mensaje que esta persona no puede ver no se informa como fallado.
        envio_fallido:
          f.estado === "resuelta" &&
          f.resultado !== null &&
          mensajeDelResultado(f.resultado, null) !== null &&
          (mensaje === null || estadoDelMensaje.get(mensaje) === "failed"),
      })),
    },
    { requestId },
  );
}
