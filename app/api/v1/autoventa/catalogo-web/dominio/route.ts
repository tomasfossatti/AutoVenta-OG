/**
 * GET /api/v1/autoventa/catalogo-web/dominio?domain=<host> — o Caddy pergunta
 * aqui antes de emitir o certificado de um subdomínio (`on_demand_tls`).
 *
 * 200 só para o subdomínio de uma agência com o catálogo publicado; 404 para o
 * resto, inclusive com `AUTOVENTA_CATALOGO_DOMINIO` vazio. Sem este filtro,
 * qualquer nome apontado para o servidor gastaria a cota de certificados.
 *
 * Sem sessão: quem pergunta é o proxy, pela rede interna. A resposta não traz
 * dado nenhum além do que a página pública já mostra.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { catalogoPublicoDoSlug } from "@/lib/autoventa/catalogo-web-leitura";
import { slugDoHost } from "@/lib/autoventa/dominio-do-catalogo";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const slug = slugDoHost(req.nextUrl.searchParams.get("domain"), {
    dominio: env.AUTOVENTA_CATALOGO_DOMINIO,
    appUrl: env.NEXT_PUBLIC_APP_URL,
  });
  if (!slug) return fail("not_found", "Domínio desconhecido.", 404, { requestId });
  try {
    const catalogo = await catalogoPublicoDoSlug(createAdminClient(), slug);
    if (!catalogo) return fail("not_found", "Domínio desconhecido.", 404, { requestId });
    return ok({ publicado: true }, { requestId });
  } catch (err) {
    logger.error("[autoventa/catalogo-web/dominio] erro ao ler", { error: String(err), requestId });
    return fail("service_unavailable", "Não foi possível conferir o domínio.", 503, { requestId });
  }
}
