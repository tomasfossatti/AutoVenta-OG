/** GET — la portada, dibujada con el precio de ahora. No se guarda (fork AutoVenta, 9918). */
import { type NextRequest } from "next/server";

import { fail } from "@/lib/api/wrappers";
import { unidadPedida } from "@/lib/autoventa/marketplace/ruta";
import { portadaDe } from "@/lib/autoventa/marketplace/servidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ productId: string }> }): Promise<Response> {
  const p = await unidadPedida(params);
  if (!p.ok) return p.response;
  const png = await portadaDe(p.leida);
  if (!png) {
    return fail("not_found", p.t("Não foi possível criar a capa. Confira se a unidade tem fotos."), 404, { requestId: p.requestId });
  }
  return new Response(png, {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Request-Id": p.requestId },
  });
}
