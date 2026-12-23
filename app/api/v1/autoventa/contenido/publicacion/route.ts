/**
 * PUT — prende o apaga la publicación en Instagram y los borradores de cada
 * unidad nueva (fork AutoVenta, F4). Solo administrador, acá y en la base.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { cuentasDeInstagram } from "@/lib/channels/social/autoventa-publicaciones";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const esquema = z.object({ publicar: z.boolean(), borradores: z.boolean(), cuenta: z.string().uuid().nullable() }).strict();

export async function PUT(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const t = (s: string) => traduzir(s, authz.user.idioma);
  const org = authz.org.orgId;
  const cuerpo = esquema.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) return fail("validation_failed", t("Escolha a conta do Instagram."), 422, { requestId });

  const { publicar, borradores, cuenta } = cuerpo.data;
  if (publicar) {
    const cuentas = await cuentasDeInstagram(createAdminClient(), org).catch(() => []);
    if (!cuentas.some((c) => c.id === cuenta)) {
      return fail("validation_failed", t("Escolha a conta do Instagram."), 422, { requestId });
    }
  }
  const { error } = await (await createClient()).from("autoventa_publicacion").upsert(
    {
      organization_id: org,
      publicar,
      borradores,
      channel_session_id: cuenta,
      updated_by_user_id: authz.user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id" },
  );
  if (error) {
    logger.error("[autoventa/publicacion] no se pudo guardar", { requestId, code: error.code });
    return fail("internal_error", t("Não foi possível salvar."), 500, { requestId });
  }
  await audit({
    action: "autoventa_contenido.publishing_updated",
    actorUserId: authz.user.id,
    organizationId: org,
    resourceType: "autoventa_publicacion",
    resourceId: null,
    requestId,
    metadata: { publicar, borradores, cuenta },
  });
  return ok({ publicar, borradores, cuenta }, { requestId });
}
