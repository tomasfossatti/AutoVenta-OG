/** GET — la cola del Marketplace: qué dar de baja, qué publicar y qué está publicado (fork AutoVenta, 9918). */
import { randomUUID } from "node:crypto";

import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { leerCola } from "@/lib/autoventa/marketplace/servidor";
import { traduzir } from "@/lib/i18n/dicionario";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  try {
    return ok({ unidades: await leerCola(await createClient(), authz.org.orgId) }, { requestId });
  } catch (e) {
    logger.error("[autoventa/marketplace] no se pudo leer la cola", { requestId, detalle: (e as Error).message });
    return fail("internal_error", traduzir("Não foi possível carregar as publicações.", authz.user.idioma), 500, { requestId });
  }
}
