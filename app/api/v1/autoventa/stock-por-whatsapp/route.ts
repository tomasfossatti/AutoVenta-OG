/**
 * GET /api/v1/autoventa/stock-por-whatsapp — el grupo del stock elegido, los
 *     grupos ligados para elegir y las fotos que llegaron por el grupo,
 *     agrupadas en lotes (un auto cada uno), sin las ya cargadas o descartadas.
 *     Etapa 4: también las novedades del grupo sobre unidades ya cargadas
 *     ("vendida", "baja a U$S 28.000") que nadie decidió, y las unidades que se
 *     pueden elegir para aplicarlas.
 * PUT /api/v1/autoventa/stock-por-whatsapp — elige el grupo (`grupo_id`) o
 *     ninguno (`null`).
 *
 * Fork AutoVenta, etapa 3 del stock por fotos (migration 9911). Gerente para
 * arriba, igual que crear una unidad; la RLS de la 9911 cobra de nuevo. Solo
 * sesión: es trabajo de la pantalla de Catálogo.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { eleccionDelGrupoSchema } from "@/lib/autoventa/stock-por-whatsapp";
import { elegirGrupoDelStock, leerEstadoDelStock } from "@/lib/autoventa/stock-por-whatsapp-leitura";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "autoventa_grupo_de_stock" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  try {
    const estado = await leerEstadoDelStock(await createClient(), authz.org.orgId);
    return ok(
      {
        grupo: estado.grupo,
        grupos: estado.grupos,
        lotes: estado.lotes.map((l) => ({
          id: l.id,
          remitente: l.remitente.propio ? null : l.remitente.nombre,
          propio: l.remitente.propio,
          recibido_en: l.recibidoEn,
          texto: l.texto,
          fotos: l.fotos,
          fotos_sin_guardar: l.fotosSinGuardar,
        })),
        lotes_fuera: estado.lotesFuera,
        novedades: estado.novedades.map((n) => ({
          id: n.id,
          remitente: n.remitente.propio ? null : n.remitente.nombre,
          propio: n.remitente.propio,
          recibido_en: n.recibidoEn,
          texto: n.texto,
          estado: n.estado,
          precio: n.precio,
          unidad_id: n.unidadId,
          por: n.por,
        })),
        novedades_fuera: estado.novedadesFuera,
        unidades: estado.unidades.map((u) => ({
          id: u.id,
          nombre: u.nombre,
          estado: u.estado,
          precio_cents: u.precioCents,
          moneda: u.moneda,
        })),
      },
      { requestId },
    );
  } catch (err) {
    logger.error("[autoventa/stock-por-whatsapp] error al leer", { error: String(err), requestId });
    return fail("internal_error", t("Não foi possível carregar as fotos do grupo."), 500, { requestId });
  }
}

export async function PUT(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "autoventa_grupo_de_stock" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  const parsed = eleccionDelGrupoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_failed", t("Dados inválidos."), 422, { requestId });

  try {
    const r = await elegirGrupoDelStock(await createClient(), authz.org.orgId, authz.user.id, parsed.data.grupo_id);
    if (!r.ok) {
      return r.motivo === "sin_permiso"
        ? fail("forbidden_role", t("Só gerentes escolhem o grupo do estoque."), 403, { requestId })
        : fail("validation_failed", t("Esse grupo não está ligado nesta conta. Ligue-o em Conexões › Grupos."), 422, {
            requestId,
          });
    }
    await audit({
      action: "autoventa_grupo_de_stock.updated",
      actorUserId: authz.user.id,
      organizationId: authz.org.orgId,
      resourceType: "autoventa_grupo_de_stock",
      resourceId: authz.org.orgId,
      metadata: { channel_session_group_id: parsed.data.grupo_id },
      requestId,
    });
    return ok({ grupo_id: parsed.data.grupo_id }, { requestId });
  } catch (err) {
    logger.error("[autoventa/stock-por-whatsapp] error al guardar", { error: String(err), requestId });
    return fail("internal_error", t("Não foi possível salvar o grupo do estoque. Tente de novo."), 500, { requestId });
  }
}
