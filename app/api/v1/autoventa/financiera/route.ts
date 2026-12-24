/**
 * La conexión de la agencia con su financiera (fork AutoVenta, migration 9917).
 *
 * GET    — si hay credenciales cargadas, si está prendida y el último problema.
 * PUT    — `{ activa, usuario?, clave? }`; usuario y clave van juntos.
 * DELETE — borra las credenciales.
 *
 * Solo administrador y solo con sesión. El usuario y la clave entran y no salen:
 * ninguna respuesta, auditoría ni log los lleva.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { borrarFinanciera, cambioDeFinancieraSchema, estadoDeFinanciera, guardarFinanciera } from "@/lib/autoventa/financiera";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  try {
    return ok(await estadoDeFinanciera(createAdminClient(), authz.org.orgId), { requestId });
  } catch (err) {
    logger.error("[autoventa/financiera] no se pudo leer", { erro: String(err), requestId });
    return fail("internal_error", traduzir("Não foi possível carregar a conexão com a financeira.", authz.user.idioma), 500, { requestId });
  }
}

export async function PUT(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const cambio = cambioDeFinancieraSchema.safeParse(await req.json().catch(() => null));
  if (!cambio.success) return fail("validation_failed", t("Preencha o usuário e a senha."), 422, { requestId });

  const admin = createAdminClient();
  try {
    if (!(await guardarFinanciera(admin, authz.org.orgId, cambio.data, authz.user.id))) {
      return fail("validation_failed", t("Preencha o usuário e a senha."), 422, { requestId });
    }
    await audit({
      action: "autoventa_financiera.updated",
      actorUserId: authz.user.id,
      organizationId: authz.org.orgId,
      resourceType: "organizations",
      resourceId: authz.org.orgId,
      metadata: { activa: cambio.data.activa, credenciales_cambiadas: cambio.data.clave !== undefined },
      requestId,
    });
    return ok(await estadoDeFinanciera(admin, authz.org.orgId), { requestId });
  } catch (err) {
    logger.error("[autoventa/financiera] no se pudo guardar", { erro: err instanceof Error ? err.message : "desconocido", requestId });
    return fail("internal_error", t("Não foi possível salvar a conexão com a financeira."), 500, { requestId });
  }
}

export async function DELETE(): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const admin = createAdminClient();
  try {
    await borrarFinanciera(admin, authz.org.orgId);
    await audit({
      action: "autoventa_financiera.removed",
      actorUserId: authz.user.id,
      organizationId: authz.org.orgId,
      resourceType: "organizations",
      resourceId: authz.org.orgId,
      requestId,
    });
    return ok(await estadoDeFinanciera(admin, authz.org.orgId), { requestId });
  } catch (err) {
    logger.error("[autoventa/financiera] no se pudo borrar", { erro: String(err), requestId });
    return fail("internal_error", traduzir("Não foi possível salvar a conexão com a financeira.", authz.user.idioma), 500, { requestId });
  }
}
