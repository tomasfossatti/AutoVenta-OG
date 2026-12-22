/**
 * PATCH — edita los textos o la fecha de una publicación, la aprueba, la
 * descarta o la vuelve a borrador (fork AutoVenta, F3).
 *
 * `updated_at` es el que la persona tenía en pantalla: si otra la cambió en el
 * medio, 409. Así nadie aprueba un texto que no leyó. Aprobar pide
 * administrador acá y también en la base (gatillo de la migración 9912).
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { esquemaTextos } from "@/lib/autoventa/contenido/reglas";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const esquema = z.union([
  z.object({ updated_at: z.string().min(1), estado: z.enum(["aprobada", "descartada", "borrador"]) }).strict(),
  z
    .object({
      updated_at: z.string().min(1),
      textos: esquemaTextos.extend({ prevista_para: z.string().datetime({ offset: true }) }).strict(),
    })
    .strict(),
]);

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const { id } = await params;

  const cuerpo = esquema.safeParse(await req.json().catch(() => null));
  const estado = cuerpo.success && "estado" in cuerpo.data ? cuerpo.data.estado : null;
  const authz = await requireRole(estado === "aprobada" ? "admin" : "manager", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const t = (s: string) => traduzir(s, authz.user.idioma);
  if (!cuerpo.success || !z.string().uuid().safeParse(id).success) {
    return fail("validation_failed", t("Revise os textos: nenhum pode ficar vazio nem passar do limite."), 422, { requestId });
  }

  const cambios = "estado" in cuerpo.data ? { estado: cuerpo.data.estado } : cuerpo.data.textos;
  const db = await createClient();
  const { data, error } = await db
    .from("autoventa_publicaciones")
    .update(cambios)
    .eq("organization_id", authz.org.orgId)
    .eq("id", id)
    .eq("updated_at", cuerpo.data.updated_at)
    .select("id, estado, updated_at")
    .maybeSingle();
  if (error) {
    if (error.code === "42501") {
      return fail("forbidden", t("Esta publicação não aceita essa mudança."), 403, { requestId });
    }
    logger.error("[autoventa/contenido] no se pudo guardar", { requestId, publicacionId: id, code: error.code });
    return fail("internal_error", t("Não foi possível salvar a publicação."), 500, { requestId });
  }
  if (!data) {
    return fail("state_conflict", t("A publicação mudou enquanto você a via. Confira a versão nova."), 409, { requestId });
  }

  await audit({
    action:
      estado === "aprobada"
        ? "autoventa_contenido.approved"
        : estado === "descartada"
          ? "autoventa_contenido.discarded"
          : "autoventa_contenido.updated",
    actorUserId: authz.user.id,
    organizationId: authz.org.orgId,
    resourceType: "autoventa_publicaciones",
    resourceId: id,
    requestId,
    metadata: { estado: data.estado },
  });
  return ok({ publicacion: data }, { requestId });
}
