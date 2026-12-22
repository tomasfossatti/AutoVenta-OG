/**
 * PUT — la marca de la agencia (fork AutoVenta): nombre, colores y los datos que
 * muestra el catálogo web. La usan el paso "Tu marca" del alta y la pantalla
 * "Logo, colores y datos". Solo sesión de administrador: el color principal
 * también tiñe el sistema de la agencia, y eso ya era de administrador.
 *
 * Qué va a dónde y en qué orden: `lib/autoventa/marca.ts`.
 */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { guardarMarca, marcaDeLaAgenciaSchema } from "@/lib/autoventa/marca";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  const cuerpo = marcaDeLaAgenciaSchema.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) {
    const primero = cuerpo.error.issues[0];
    return fail("validation_failed", primero?.message ?? t("Dados da marca inválidos."), 422, {
      requestId,
      details: { campo: primero?.path.join(".") },
    });
  }

  const organizationId = authz.org.orgId;
  const r = await guardarMarca(await createClient(), createAdminClient(), organizationId, authz.user.id, cuerpo.data);
  if (!r.ok) {
    if (r.motivo === "invalido") {
      return fail("validation_failed", r.mensaje, 422, { requestId, details: { campo: r.campo } });
    }
    if (r.motivo === "sin_permiso") {
      return fail("forbidden", t("Só um administrador pode mudar a marca da agência."), 403, { requestId });
    }
    logger.error("[autoventa/marca] erro ao gravar", { requestId, detalle: r.detalle });
    return fail("internal_error", t("Não foi possível salvar a marca. Tente de novo."), 500, { requestId });
  }

  await audit({
    action: "autoventa_marca.updated",
    actorUserId: authz.user.id,
    organizationId,
    resourceType: "organizations",
    resourceId: organizationId,
    // Forma, nunca contenido: la auditoría es append-only.
    metadata: { con_colores: cuerpo.data.colores !== undefined },
    requestId,
  });
  // El nombre y el color los pintan los layouts, no la página que guardó.
  revalidatePath("/app", "layout");
  revalidatePath("/onboarding", "layout");
  return ok({ guardada: true }, { requestId });
}
