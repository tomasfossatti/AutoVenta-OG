/** GET — el ZIP con la portada, las fotos en orden y el texto, para publicar a mano (fork AutoVenta, 9918). */
import { type NextRequest } from "next/server";

import { fail } from "@/lib/api/wrappers";
import { unidadPedida } from "@/lib/autoventa/marketplace/ruta";
import { descargaDe } from "@/lib/autoventa/marketplace/servidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ productId: string }> }): Promise<Response> {
  const p = await unidadPedida(params);
  if (!p.ok) return p.response;
  const { requestId, t, leida } = p;
  if (!leida.disponible || leida.paquete.faltan.obligatorios.length > 0) {
    return fail(
      "validation_failed",
      t("Para baixar, a unidade precisa estar disponível e com os dados obrigatórios completos."),
      422,
      { requestId },
    );
  }
  const descarga = await descargaDe(leida);
  if (!descarga) return fail("internal_error", t("Não foi possível baixar as fotos. Tente de novo."), 500, { requestId });
  return new Response(descarga.zip, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${descarga.nombre}"`,
      "Cache-Control": "private, no-store",
      "X-Request-Id": requestId,
    },
  });
}
