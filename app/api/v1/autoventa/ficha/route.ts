/**
 * A ficha da agência (fork AutoVenta, F1, migration 9909).
 *
 * GET   — a ficha validada, a marca da tela Marca e o que falta por parte.
 * PATCH — `{ seccion, datos }`: grava UMA seção. Gerente para cima; a RLS da
 *         tabela é a segunda trava.
 *
 * Tudo passa por `lib/autoventa/ficha.ts`, a porta única da ficha.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { resolveAuthDual, tetoDeEscritaDoToken } from "@/lib/api/auth-dual";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { esSeccion, guardarSeccion, leerFicha } from "@/lib/autoventa/ficha";
import { traduzir } from "@/lib/i18n/dicionario";
import { IDIOMA_PADRAO } from "@/lib/i18n/idiomas";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await resolveAuthDual(req, {
    requestId,
    resource: "organizations",
    role: "viewer",
    scope: "mcp:read",
  });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.idioma ?? IDIOMA_PADRAO);

  const r = await leerFicha(authz.supabase, authz.organizationId);
  if (!r.ok) {
    if (r.error.campo) {
      return fail("validation_failed", r.error.mensaje, 422, { requestId, details: { campo: r.error.campo } });
    }
    logger.error("[autoventa/ficha] erro ao ler", { requestId, mensaje: r.error.mensaje });
    return fail("internal_error", t("Não foi possível carregar a ficha da agência."), 500, { requestId });
  }
  return ok(
    { ficha: r.ficha, marcaDelSistema: r.marcaDelSistema, faltantes: r.faltantes, guardada: r.guardada },
    { requestId },
  );
}

export async function PATCH(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const authz = await resolveAuthDual(req, {
    requestId,
    resource: "organizations",
    role: "manager",
    scope: "mcp:write",
  });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.idioma ?? IDIOMA_PADRAO);
  const teto = await tetoDeEscritaDoToken(authz, "autoventa_ficha", requestId);
  if (teto) return teto;

  const corpo = (await req.json().catch(() => null)) as { seccion?: unknown; datos?: unknown } | null;
  if (!corpo || !esSeccion(corpo.seccion)) {
    return fail("validation_failed", t("Seção da ficha inválida."), 422, { requestId });
  }

  const usuarioId = authz.actor.type === "user" ? authz.actor.id : null;
  const r = await guardarSeccion(authz.supabase, authz.organizationId, corpo.seccion, corpo.datos, usuarioId);
  if (!r.ok) {
    if (r.motivo === "invalido") {
      return fail("validation_failed", r.error.mensaje, 422, { requestId, details: { campo: r.error.campo } });
    }
    if (r.motivo === "sin_permiso") {
      return fail("forbidden", t("Só gerente ou administrador pode editar a ficha da agência."), 403, { requestId });
    }
    logger.error("[autoventa/ficha] erro ao gravar", { requestId, seccion: corpo.seccion });
    return fail("internal_error", t("Não foi possível salvar a ficha da agência."), 500, { requestId });
  }

  await audit({
    action: "autoventa_ficha.updated",
    actorUserId: usuarioId,
    actorApiTokenId: authz.apiTokenId ?? null,
    organizationId: authz.organizationId,
    resourceType: "organizations",
    resourceId: authz.organizationId,
    metadata: { seccion: corpo.seccion },
    requestId,
  });

  return ok({ seccion: corpo.seccion, datos: r.datos }, { requestId });
}
