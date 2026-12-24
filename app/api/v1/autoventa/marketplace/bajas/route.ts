/**
 * POST — registra que la publicación ya se borró de Facebook (fork AutoVenta, 9918).
 *
 * Va por id de registro y no de unidad, porque la unidad puede haberse borrado
 * del stock. Después de la baja, la unidad se puede volver a publicar.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { esquemaDeBaja } from "@/lib/autoventa/marketplace/reglas";
import { darDeBaja } from "@/lib/autoventa/marketplace/servidor";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const t = (s: string) => traduzir(s, authz.user.idioma);

  const cuerpo = esquemaDeBaja.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) return fail("validation_failed", t("Dados inválidos."), 422, { requestId });

  const r = await darDeBaja(authz.org.orgId, cuerpo.data.id, cuerpo.data.updated_at);
  if (!r.ok) {
    return r.motivo === "error"
      ? fail("internal_error", t("Não foi possível salvar."), 500, { requestId })
      : fail("state_conflict", t("Outra pessoa mudou esta unidade. Confira a versão nova."), 409, { requestId });
  }
  await audit({
    action: "autoventa_marketplace.taken_down",
    actorUserId: authz.user.id,
    organizationId: authz.org.orgId,
    resourceType: "autoventa_marketplace",
    resourceId: cuerpo.data.id,
    requestId,
    metadata: { product_id: r.product_id },
  });
  return ok({ id: cuerpo.data.id }, { requestId });
}
