/**
 * POST /api/v1/autoventa/stock-por-whatsapp/novedades — decide una novedad del
 * grupo del stock: `aplicada` cambia el estado y/o el precio de la unidad
 * elegida; `ignorada` la saca de la lista sin tocar nada. La pantalla propone,
 * la persona confirma: nada de lo que se lee en el grupo cambia una unidad solo.
 *
 * Fork AutoVenta, etapa 4 del stock por fotos (migration 9912). Gerente para
 * arriba, igual que editar una unidad; la RLS de `catalog_*` y de la 9912
 * cobra de nuevo. La mensaje tiene que ser un texto del grupo del stock de esta
 * organización y la unidad, de esta organización; si no, 422. Una mensaje ya
 * decidida da 409: la primera decisión vale.
 *
 * El precio nuevo pasa por el mismo piso que `PATCH /api/v1/products/:id`: con
 * el módulo de servicios instalado, no puede quedar debajo de la seña fija del
 * servicio. Leer la bandera del módulo es lo único que usa service role (es de
 * la instalación, no de la organización).
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { decisionDeNovedadSchema } from "@/lib/autoventa/novedades-de-stock";
import { decidirNovedad } from "@/lib/autoventa/novedades-de-stock-leitura";
import { requireRole } from "@/lib/auth/require-role";
import { MODULO_SERVICOS, sinaisFixosQueTravamPreco } from "@/lib/catalogo/servicos-supabase";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { moduloLigado } from "@/lib/instalacao/modulos";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const MENSAJE_POR_MOTIVO = {
  sin_grupo: "Escolha primeiro o grupo do estoque.",
  fuera_del_grupo: "Essa mensagem não é do grupo do estoque.",
  producto_ajeno: "Essa unidade não é desta conta.",
  sin_ficha: "Essa unidade não tem ficha de veículo. Abra a unidade e preencha a ficha antes de mudar o estado.",
} as const;

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "autoventa_novedades_de_stock" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  const parsed = decisionDeNovedadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_failed", t("Dados inválidos."), 422, { requestId });
  const d = parsed.data;

  try {
    const db = await createClient();
    if (d.destino === "aplicada" && d.precio && (await moduloLigado(createAdminClient(), MODULO_SERVICOS))) {
      const sinal = (await sinaisFixosQueTravamPreco(db, authz.org.orgId, [d.producto_id])).get(d.producto_id);
      if (sinal !== undefined && d.precio.cents < sinal) {
        return fail("validation_failed", t("O preço ficaria abaixo do sinal fixo do serviço."), 422, { requestId });
      }
    }
    const r = await decidirNovedad(db, authz.org.orgId, authz.user.id, d);
    if (!r.ok) {
      if (r.motivo === "sin_permiso") return fail("forbidden_role", t("Só gerentes editam unidades."), 403, { requestId });
      if (r.motivo === "ya_decidida") return fail("state_conflict", t("Alguém já decidiu essa novidade."), 409, { requestId });
      return fail("validation_failed", t(MENSAJE_POR_MOTIVO[r.motivo]), 422, { requestId });
    }
    if (d.destino === "aplicada") {
      const productoId = d.producto_id;
      await audit({
        action: "autoventa_novedad_de_stock.aplicada",
        actorUserId: authz.user.id,
        organizationId: authz.org.orgId,
        resourceType: "catalog_products",
        resourceId: productoId,
        metadata: { message_id: d.mensaje_id, antes: r.antes, despues: r.despues },
        requestId,
      });
    } else {
      const mensajeId = d.mensaje_id;
      await audit({
        action: "autoventa_novedad_de_stock.ignorada",
        actorUserId: authz.user.id,
        organizationId: authz.org.orgId,
        resourceType: "autoventa_novedades_de_stock",
        resourceId: mensajeId,
        metadata: {},
        requestId,
      });
    }
    return ok({ destino: d.destino, despues: r.despues }, { requestId });
  } catch (err) {
    logger.error("[autoventa/stock-por-whatsapp/novedades] error al decidir", { error: String(err), requestId });
    return fail("internal_error", t("Não foi possível aplicar a novidade. Tente de novo."), 500, { requestId });
  }
}
