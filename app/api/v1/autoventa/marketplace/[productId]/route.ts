/**
 * GET — el paquete de una unidad. PATCH — ajusta el texto o la portada, completa
 * un dato vacío de la ficha o registra lo que pasó en Facebook (fork AutoVenta, 9918).
 *
 * `updated_at` es el que la persona tenía en pantalla: si otra cambió algo en el
 * medio, 409.
 */
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { esquemaDeCambio } from "@/lib/autoventa/marketplace/reglas";
import { unidadPedida } from "@/lib/autoventa/marketplace/ruta";
import { aplicarCambio, detalleDe } from "@/lib/autoventa/marketplace/servidor";
import { requireSupportWrite } from "@/lib/impersonate/support";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ productId: string }> };

export async function GET(_req: NextRequest, { params }: Contexto): Promise<Response> {
  const p = await unidadPedida(params);
  if (!p.ok) return p.response;
  return ok(await detalleDe(p.leida), { requestId: p.requestId });
}

const ACCION = {
  preparar: "autoventa_marketplace.prepared",
  completar: "autoventa_marketplace.vehicle_completed",
  registrar: "autoventa_marketplace.registered",
} as const;

export async function PATCH(req: NextRequest, { params }: Contexto): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const p = await unidadPedida(params);
  if (!p.ok) return p.response;
  const { requestId, t } = p;

  const cuerpo = esquemaDeCambio.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) {
    const link = cuerpo.error.issues.some((i) => i.path[0] === "link");
    return fail(
      "validation_failed",
      link ? t("O link precisa ser de facebook.com e começar com https.") : t("Confira os dados: há algum vazio ou longo demais."),
      422,
      { requestId },
    );
  }

  const r = await aplicarCambio(p.orgId, p.leida, cuerpo.data, p.user.id);
  if (!r.ok) {
    switch (r.motivo) {
      case "cambio_en_el_medio":
        return fail("state_conflict", t("Outra pessoa mudou esta unidade. Confira a versão nova."), 409, { requestId });
      case "foto_ajena":
        return fail("validation_failed", t("Essa foto não é desta unidade."), 422, { requestId });
      case "nada_para_completar":
        return fail("validation_failed", t("Escolha pelo menos um dado para completar."), 422, { requestId });
      case "no_se_puede_registrar":
        return fail(
          "validation_failed",
          t("Para registrar, a unidade precisa estar disponível e com os dados obrigatórios completos."),
          422,
          { requestId },
        );
      default:
        return fail("internal_error", t("Não foi possível salvar."), 500, { requestId });
    }
  }

  const cambio = cuerpo.data;
  await audit({
    action: ACCION[cambio.accion],
    actorUserId: p.user.id,
    organizationId: p.orgId,
    resourceType: cambio.accion === "completar" ? "catalog_vehicle_details" : "autoventa_marketplace",
    resourceId: cambio.accion === "completar" ? p.leida.unidad.id : r.registroId,
    requestId,
    metadata:
      cambio.accion === "registrar"
        ? { product_id: p.leida.unidad.id, antes: r.anterior, estado: cambio.estado, perfil: cambio.perfil, link: cambio.link ?? null }
        : cambio.accion === "completar"
          ? { carroceria: cambio.carroceria, combustible: cambio.combustible, transmision: cambio.transmision }
          : { product_id: p.leida.unidad.id, descripcion: cambio.descripcion !== undefined, portada: cambio.portada !== undefined },
  });
  return ok({ registro_id: r.registroId }, { requestId });
}
