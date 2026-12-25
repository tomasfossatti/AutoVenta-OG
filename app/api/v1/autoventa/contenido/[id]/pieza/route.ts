/**
 * POST — crea la imagen de un post o una historia con unidad, o la cambia por el
 * diseño siguiente (fork AutoVenta, F4). Sin IA. Si estaba aprobada vuelve a
 * borrador: lo hace el gatillo de la base al cambiar `archivos`.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import type { Formato } from "@/lib/autoventa/contenido/reglas";
import { conexionDe } from "@/lib/autoventa/contenido/servidor";
import { leerFicha } from "@/lib/autoventa/ficha";
import { borrarPiezas, guardarPieza, leerUnidad, reunirMaterial } from "@/lib/autoventa/piezas/archivo";
import { llevaPieza, varianteDe, varianteSiguiente, type Pieza } from "@/lib/autoventa/piezas/reglas";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const esquema = z.object({ updated_at: z.string().min(1) }).strict();

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const t = (s: string) => traduzir(s, authz.user.idioma);
  const org = authz.org.orgId;
  const { id } = await params;
  const cuerpo = esquema.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success || !z.string().uuid().safeParse(id).success) {
    return fail("validation_failed", t("Publicação não encontrada."), 422, { requestId });
  }

  const { data: p, error } = await (await createClient())
    .from("autoventa_publicaciones")
    .select("formato, product_id, archivos, pieza, estado")
    .eq("organization_id", org)
    .eq("id", id)
    .eq("updated_at", cuerpo.data.updated_at)
    .maybeSingle();
  if (error) return fail("internal_error", t("Não foi possível criar a imagem."), 500, { requestId });
  if (!p) {
    return fail("state_conflict", t("A publicação mudou enquanto você a via. Confira a versão nova."), 409, { requestId });
  }
  const formato = p.formato as Formato;
  if ((p.estado !== "borrador" && p.estado !== "aprobada") || !llevaPieza(formato) || !p.product_id) {
    return fail("validation_failed", t("Só um post ou uma story com unidade leva imagem automática."), 422, { requestId });
  }

  const admin = createAdminClient();
  try {
    const [unidad, ficha] = await Promise.all([leerUnidad(admin, org, p.product_id), leerFicha(admin, org)]);
    if (!ficha.ok) throw new Error("ficha_no_leida");
    const material = unidad ? await reunirMaterial(admin, org, unidad, ficha.marcaDelSistema) : null;
    if (!material) return fail("validation_failed", t("A unidade não tem foto. Suba uma no estoque."), 422, { requestId });

    const anterior = p.pieza as Pieza | null;
    const variante = anterior ? varianteSiguiente(anterior.variante) : varianteDe(p.product_id);
    const nueva = await guardarPieza(admin, { org, publicacionId: id, formato, variante, material });
    const { rowCount } = await conexionDe(org).pool.query(
      `update public.autoventa_publicaciones set archivos = array[$4::text], pieza = $5::jsonb
        where organization_id = $1 and id = $2 and updated_at = $3::timestamptz and estado in ('borrador', 'aprobada')`,
      [org, id, cuerpo.data.updated_at, nueva.archivo, JSON.stringify(nueva.pieza)],
    );
    if (rowCount !== 1) {
      await borrarPiezas(admin, [nueva.archivo]);
      return fail("state_conflict", t("A publicação mudou enquanto você a via. Confira a versão nova."), 409, { requestId });
    }
    await borrarPiezas(admin, (p.archivos as string[]).filter((a) => a.startsWith(`${org}/${id}/`)));
    await audit({
      action: "autoventa_contenido.piece_created",
      actorUserId: authz.user.id,
      organizationId: org,
      resourceType: "autoventa_publicaciones",
      resourceId: id,
      requestId,
      metadata: { variante },
    });
    return ok({ variante }, { requestId });
  } catch (err) {
    logger.error("[autoventa/pieza] no se pudo crear", {
      requestId,
      publicacionId: id,
      error: err instanceof Error ? err.message : String(err),
    });
    return fail("internal_error", t("Não foi possível criar a imagem."), 500, { requestId });
  }
}
