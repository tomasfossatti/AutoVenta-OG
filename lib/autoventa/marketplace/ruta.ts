/** Lo que repiten las rutas de una unidad: rol, id válido y lectura (fork AutoVenta, 9918). */
import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";

import { fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

import { leerUnidad } from "./servidor";

export async function unidadPedida(params: Promise<{ productId: string }>) {
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "organizations" });
  if (!authz.ok) return { ok: false as const, response: authz.response };
  const t = (s: string) => traduzir(s, authz.user.idioma);
  const { productId } = await params;
  const noExiste = () => fail("not_found", t("Esta unidade não está mais no estoque."), 404, { requestId });
  if (!z.string().uuid().safeParse(productId).success) return { ok: false as const, response: noExiste() };
  try {
    const leida = await leerUnidad(await createClient(), authz.org.orgId, productId);
    if (!leida) return { ok: false as const, response: noExiste() };
    return { ok: true as const, requestId, user: authz.user, orgId: authz.org.orgId, t, leida };
  } catch (e) {
    logger.error("[autoventa/marketplace] no se pudo leer la unidad", { requestId, detalle: (e as Error).message });
    return { ok: false as const, response: fail("internal_error", t("Não foi possível carregar a unidade."), 500, { requestId }) };
  }
}
