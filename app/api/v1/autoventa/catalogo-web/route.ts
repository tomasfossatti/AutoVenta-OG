/**
 * GET /api/v1/autoventa/catalogo-web — a chave do catálogo web da agência, o
 *     endereço público e o número sugerido para o botão de WhatsApp.
 * PUT /api/v1/autoventa/catalogo-web — liga ou desliga a página, troca o número
 *     e decide se mostra preço. Gerente para cima; a RLS da 9910 cobra de novo.
 *
 * Fork AutoVenta, etapa 1 do stock por fotos (migration 9910). A página pública
 * em si é `app/catalogo/[slug]`; esta rota só serve a tarjeta da tela do
 * catálogo (`app/app/products`).
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { resolveAuthDual, tetoDeEscritaDoToken } from "@/lib/api/auth-dual";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { caminhoDoCatalogo, configuracaoDoCatalogoWebSchema } from "@/lib/autoventa/catalogo-web";
import { guardarConfiguracao, lerConfiguracao, numeroSugerido } from "@/lib/autoventa/catalogo-web-leitura";
import { traduzir } from "@/lib/i18n/dicionario";
import { IDIOMA_PADRAO } from "@/lib/i18n/idiomas";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

async function slugDaOrganizacao(organizationId: string): Promise<string | null> {
  const { data } = await createAdminClient()
    .from("organizations")
    .select("slug")
    .eq("id", organizationId)
    .maybeSingle();
  return (data as { slug?: string } | null)?.slug ?? null;
}

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await resolveAuthDual(req, {
    requestId,
    resource: "autoventa_catalogo_web",
    role: "viewer",
    scope: "config:read",
    tokenRole: "admin",
  });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.idioma ?? IDIOMA_PADRAO);

  try {
    const [config, slug, sugerido] = await Promise.all([
      lerConfiguracao(authz.supabase, authz.organizationId),
      slugDaOrganizacao(authz.organizationId),
      numeroSugerido(authz.supabase, authz.organizationId),
    ]);
    return ok(
      { ...config, caminho: slug ? caminhoDoCatalogo(slug) : null, whatsapp_sugerido: sugerido },
      { requestId },
    );
  } catch (err) {
    logger.error("[autoventa/catalogo-web] erro ao ler", { error: String(err), requestId });
    return fail("internal_error", t("Não foi possível carregar o catálogo web."), 500, { requestId });
  }
}

export async function PUT(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const authz = await resolveAuthDual(req, {
    requestId,
    resource: "autoventa_catalogo_web",
    role: "manager",
    scope: "config:write",
    tokenRole: "admin",
  });
  if (!authz.ok) return authz.response;
  const teto = await tetoDeEscritaDoToken(authz, "autoventa_catalogo_web", requestId);
  if (teto) return teto;
  const t = (texto: string) => traduzir(texto, authz.idioma ?? IDIOMA_PADRAO);

  const parsed = configuracaoDoCatalogoWebSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const numero = parsed.error.issues.some((i) => i.path[0] === "whatsapp");
    return fail(
      "validation_failed",
      numero
        ? t("O número de WhatsApp precisa ter de 8 a 15 dígitos, com o código do país.")
        : t("Dados inválidos."),
      422,
      { requestId, details: parsed.error.flatten().fieldErrors as Record<string, unknown> },
    );
  }

  const userId = authz.actor.type === "user" ? authz.actor.id : null;
  try {
    const antes = await lerConfiguracao(authz.supabase, authz.organizationId);
    const r = await guardarConfiguracao(authz.supabase, authz.organizationId, userId, parsed.data);
    if (!r.ok) {
      const papel = r.mensagem.includes("row-level security");
      return fail(
        papel ? "forbidden_role" : "validation_failed",
        papel ? t("Só gerentes podem publicar o catálogo web.") : t("Dados inválidos."),
        papel ? 403 : 422,
        { requestId },
      );
    }

    await audit({
      action: "autoventa_catalogo_web.updated",
      actorUserId: userId,
      actorApiTokenId: authz.apiTokenId ?? null,
      organizationId: authz.organizationId,
      resourceType: "autoventa_catalogo_web",
      resourceId: authz.organizationId,
      metadata: {
        habilitado: parsed.data.habilitado,
        habilitado_antes: antes.habilitado,
        mostrar_precio: parsed.data.mostrar_precio,
        con_whatsapp: parsed.data.whatsapp !== null,
      },
      requestId,
    });

    const slug = await slugDaOrganizacao(authz.organizationId);
    return ok({ ...parsed.data, caminho: slug ? caminhoDoCatalogo(slug) : null }, { requestId });
  } catch (err) {
    logger.error("[autoventa/catalogo-web] erro ao salvar", { error: String(err), requestId });
    return fail("internal_error", t("Não foi possível salvar o catálogo web. Tente de novo."), 500, { requestId });
  }
}
