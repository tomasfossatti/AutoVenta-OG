/**
 * POST /api/v1/autoventa/stock-por-whatsapp/lotes — marca las fotos de un lote
 * del grupo del stock como `cargada` (con la unidad que se creó con ellas) o
 * `descartada`. La pantalla deja de mostrar el lote.
 *
 * Fork AutoVenta, etapa 3 del stock por fotos (migration 9911). Gerente para
 * arriba. Toda foto tiene que ser de la conversación del grupo del stock de
 * esta organización, y la unidad también tiene que ser de ella; si no, 422.
 * Repetir la misma marca no cambia nada (la primera vale).
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { marcaDeLoteSchema } from "@/lib/autoventa/stock-por-whatsapp";
import { marcarLote } from "@/lib/autoventa/stock-por-whatsapp-leitura";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const MENSAJE_POR_MOTIVO = {
  sin_grupo: "Escolha primeiro o grupo do estoque.",
  fuera_del_grupo: "Alguma dessas fotos não é do grupo do estoque.",
  producto_ajeno: "Essa unidade não é desta conta.",
  grupo_ajeno: "Esse grupo não está ligado nesta conta. Ligue-o em Conexões › Grupos.",
} as const;

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "autoventa_fotos_de_stock_usadas" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  const parsed = marcaDeLoteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_failed", t("Dados inválidos."), 422, { requestId });

  try {
    const r = await marcarLote(await createClient(), authz.org.orgId, authz.user.id, parsed.data);
    if (!r.ok) {
      if (r.motivo === "sin_permiso") {
        return fail("forbidden_role", t("Só gerentes cadastram unidades."), 403, { requestId });
      }
      return fail("validation_failed", t(MENSAJE_POR_MOTIVO[r.motivo]), 422, { requestId });
    }
    // La clave de `autoventa_fotos_de_stock_usadas` es el id del mensaje: la primera foto nombra el lote.
    const primeraFotoId = parsed.data.mensajes[0] ?? null;
    await audit({
      action: parsed.data.destino === "cargada" ? "autoventa_lote_de_stock.cargado" : "autoventa_lote_de_stock.descartado",
      actorUserId: authz.user.id,
      organizationId: authz.org.orgId,
      resourceType: "autoventa_fotos_de_stock_usadas",
      resourceId: primeraFotoId,
      metadata: {
        fotos: parsed.data.mensajes.length,
        ...(parsed.data.destino === "cargada" ? { product_id: parsed.data.producto_id } : {}),
      },
      requestId,
    });
    return ok({ destino: parsed.data.destino, fotos: parsed.data.mensajes.length }, { requestId });
  } catch (err) {
    logger.error("[autoventa/stock-por-whatsapp/lotes] error al marcar", { error: String(err), requestId });
    return fail("internal_error", t("Não foi possível marcar as fotos do grupo. Tente de novo."), 500, { requestId });
  }
}
