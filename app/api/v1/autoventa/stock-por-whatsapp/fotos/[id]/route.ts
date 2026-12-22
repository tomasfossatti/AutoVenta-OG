/**
 * GET /api/v1/autoventa/stock-por-whatsapp/fotos/[id] — los bytes de una foto
 * del grupo del stock, desde el Storage.
 *
 * Fork AutoVenta, etapa 3 del stock por fotos. La tarjeta de Catálogo pide los
 * bytes por acá (misma origen) para armar el `File` que la etapa 2 ya sabe leer
 * y subir a la unidad, y como miniatura del lote. Gerente para arriba; la foto
 * tiene que ser de la conversación del grupo del stock de esta organización.
 * 409 cuando el WhatsApp todavía no terminó de entregarla.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail } from "@/lib/api/wrappers";
import { fotoDelGrupo } from "@/lib/autoventa/stock-por-whatsapp-leitura";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface RouteCtx {
  params: Promise<{ id: string }>;
}

export async function GET(_req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "autoventa_grupo_de_stock" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  const id = z.string().uuid().safeParse((await ctx.params).id);
  if (!id.success) return fail("not_found", t("Foto não encontrada."), 404, { requestId });

  try {
    const foto = await fotoDelGrupo(await createClient(), authz.org.orgId, id.data);
    if (!foto.ok) {
      return foto.motivo === "sin_guardar"
        ? fail("conflict", t("Esta foto ainda está chegando do WhatsApp. Tente em um minuto."), 409, { requestId })
        : fail("not_found", t("Foto não encontrada."), 404, { requestId });
    }
    return new Response(new Blob([foto.bytes as Uint8Array<ArrayBuffer>], { type: foto.mime }), {
      status: 200,
      headers: {
        "Content-Type": foto.mime,
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "X-Request-Id": requestId,
      },
    });
  } catch (err) {
    logger.error("[autoventa/stock-por-whatsapp/fotos] error al leer", { error: String(err), requestId });
    return fail("internal_error", t("Não foi possível abrir a foto."), 500, { requestId });
  }
}
