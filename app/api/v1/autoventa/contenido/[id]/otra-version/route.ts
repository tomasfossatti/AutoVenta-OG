/** POST `{ comentario, updated_at }` — la IA rehace UNA publicación (fork AutoVenta, F3). */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { pedirOtraVersion } from "@/lib/autoventa/contenido/semana";
import { conexionDe } from "@/lib/autoventa/contenido/servidor";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const esquema = z
  .object({ comentario: z.string().trim().min(3).max(600), updated_at: z.string().datetime({ offset: true }) })
  .strict();

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const { id } = await params;
  const authz = await requireRole("manager", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const t = (s: string) => traduzir(s, authz.user.idioma);

  const cuerpo = esquema.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success || !z.string().uuid().safeParse(id).success) {
    return fail("validation_failed", t("Escreva o que você quer mudar."), 422, { requestId });
  }

  const org = authz.org.orgId;
  const r = await pedirOtraVersion(conexionDe(org), await createClient(), {
    id,
    comentario: cuerpo.data.comentario,
    updatedAt: cuerpo.data.updated_at,
    usuarioId: authz.user.id,
  });
  if (!r.ok) {
    switch (r.motivo) {
      case "no_encontrada":
        return fail("not_found", t("Publicação não encontrada."), 404, { requestId });
      case "cambio":
        return fail("state_conflict", t("A publicação mudou enquanto você a via. Confira a versão nova."), 409, { requestId });
      case "estado":
        return fail("state_conflict", t("Esta publicação não aceita essa mudança."), 409, { requestId });
      case "tope":
        return fail("state_conflict", t("Esta publicação já teve 10 versões. Edite o texto à mão."), 409, { requestId });
      case "fallo":
        return fail("internal_error", t(r.frase), 502, { requestId });
    }
  }
  await audit({
    action: "autoventa_contenido.regenerated",
    actorUserId: authz.user.id,
    organizationId: org,
    resourceType: "autoventa_publicaciones",
    resourceId: id,
    requestId,
    metadata: {},
  });
  return ok({ id }, { requestId });
}
