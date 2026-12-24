/**
 * POST  /api/v1/leads/:id/financiacion/:precalificacionId — devuelve el DNI que el
 *       cliente escribió, para que el vendedor haga la consulta. Queda auditado.
 * PATCH — `{accion:"resolver", resultado}`, `{accion:"cancelar"}` o `{accion:"reenviar"}`.
 *
 * Fork AutoVenta (migration 9916). La tabla no acepta escrituras de sesión: el
 * papel y la visibilidad del negocio se deciden acá, y recién después escribe el
 * servidor, siempre con la organización de la sesión.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { leerDnis } from "@/lib/autoventa/precalificacion/consentimiento";
import { aplicarCambio } from "@/lib/autoventa/precalificacion/resolver";
import { cambioDePrecalificacionSchema } from "@/lib/autoventa/precalificacion/resultado";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface RouteCtx {
  params: Promise<{ id: string; precalificacionId: string }>;
}

async function abrir(ctx: RouteCtx, requestId: string) {
  const authz = await requireRole("agent", { requestId, resource: "crm_leads" });
  if (!authz.ok) return { ok: false as const, respuesta: authz.response };
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const { id: leadId, precalificacionId } = await ctx.params;
  const supabase = await createClient();
  // Con la sesión, para que valga la regla de quién ve cada negocio.
  const { data } = await supabase
    .from("crm_leads")
    .select("id, contact_id")
    .eq("organization_id", authz.org.orgId)
    .eq("id", leadId)
    .maybeSingle();
  if (!data) return { ok: false as const, respuesta: fail("not_found", t("Lead não encontrado."), 404, { requestId }) };
  const contactId = (data as { contact_id: string | null }).contact_id;
  return { ok: true as const, authz, t, supabase, leadId, precalificacionId, contactId };
}

export async function POST(_req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const a = await abrir(ctx, requestId);
  if (!a.ok) return a.respuesta;
  const organizationId = a.authz.org.orgId;

  const { data } = await a.supabase
    .from("autoventa_precalificaciones")
    .select("dni_message_id")
    .eq("organization_id", organizationId)
    .eq("lead_id", a.leadId)
    .eq("id", a.precalificacionId)
    .neq("estado", "cancelada")
    .maybeSingle();
  const mensajeId = (data as { dni_message_id: string | null } | null)?.dni_message_id;
  const { data: mensaje } = mensajeId
    ? await a.supabase.from("messages").select("body").eq("organization_id", organizationId).eq("id", mensajeId).maybeSingle()
    : { data: null };
  const [dni] = leerDnis((mensaje as { body: string | null } | null)?.body ?? "");
  if (!dni) return fail("not_found", a.t("O DNI não está mais disponível. Peça de novo ao cliente."), 404, { requestId });

  await audit({
    action: "autoventa_precalificacion.dni_viewed",
    actorUserId: a.authz.user.id,
    organizationId,
    resourceType: "autoventa_precalificaciones",
    resourceId: a.precalificacionId,
    requestId,
    metadata: { lead_id: a.leadId },
  });
  return ok({ dni }, { requestId });
}

export async function PATCH(req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const a = await abrir(ctx, requestId);
  if (!a.ok) return a.respuesta;
  const cambio = cambioDePrecalificacionSchema.safeParse(await req.json().catch(() => null));
  if (!cambio.success) return fail("validation_failed", a.t("Dados inválidos."), 422, { requestId });

  try {
    const r = await aplicarCambio(createAdminClient(), {
      organizationId: a.authz.org.orgId,
      leadId: a.leadId,
      contactId: a.contactId,
      precalificacionId: a.precalificacionId,
      cambio: cambio.data,
      actor: { type: "user", id: a.authz.user.id },
      requestId,
      idioma: a.authz.user.idioma,
    });
    if (r.ok) return ok({ envio: r.envio }, { requestId });
    if (r.codigo === "no_encontrada") return fail("not_found", a.t("Pré-qualificação não encontrada."), 404, { requestId });
    return fail("state_conflict", a.t("Esta pré-qualificação já mudou. Atualize a tela."), 409, { requestId });
  } catch (err) {
    logger.error("[autoventa/financiacion] no se pudo guardar", { erro: String(err), requestId });
    return fail("internal_error", a.t("Não foi possível salvar o resultado. Tente de novo."), 500, { requestId });
  }
}
