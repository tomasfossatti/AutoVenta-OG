/**
 * POST /api/v1/autoventa/carga-desde-fotos — lee de 1 a 5 fotos de un auto (y
 * el texto que vino con ellas) y devuelve un BORRADOR de unidad. No guarda
 * nada: la unidad se crea después, cuando la persona confirma en la pantalla
 * de Catálogo, por `POST /api/v1/products` y `POST /api/v1/products/[id]/fotos`.
 *
 * Fork AutoVenta, etapa 2 del stock por fotos. Gerente para arriba, igual que
 * crear una unidad. Solo sesión: subir fotos y revisar un borrador es trabajo
 * de pantalla, y cada lectura cuesta una llamada de IA.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { env } from "@/lib/env";
import { llmEdgeConfigFromEnv } from "@/lib/agent-engine/edge/llm/credentials";
import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { getSkillsPool } from "@/lib/ai/skills/db";
import { lerCorpoComTeto } from "@/lib/api/corpo-com-teto";
import { fail, ok } from "@/lib/api/wrappers";
import { FOTOS_POR_LECTURA, TEXTO_MAXIMO } from "@/lib/autoventa/carga-desde-fotos";
import { leerFotosDelAuto, type FotoParaLeer, type MotivoSinLectura } from "@/lib/autoventa/carga-desde-fotos-leitura";
import { requireRole } from "@/lib/auth/require-role";
import { farejarTipo } from "@/lib/branding/logo-arquivo";
import { TAMANHO_MAXIMO_DA_FOTO } from "@/lib/catalogo/fotos";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Lecturas por organización por hora: alcanza para cargar el stock de una mañana y corta un bucle. */
export const LECTURAS_POR_HORA = 60;

/** Lo que la persona lee cuando no hubo borrador. La clave es el portugués del diccionario. */
const MENSAJE_POR_MOTIVO: Record<MotivoSinLectura, string> = {
  sin_ia: "A IA ainda não está configurada nesta empresa. Configure um provedor em IA › Provedores.",
  sin_vision:
    "O modelo de IA configurado não lê fotos. Quem administra a conta escolhe, em IA › Provedores › \"Ler as fotos de um veículo\", um modelo que veja imagens (por exemplo, Gemini Flash).",
  sin_presupuesto: "O limite de gasto com IA deste mês foi atingido. Ajuste em Uso de IA › Orçamento.",
  no_leyo: "A IA não conseguiu ler estas fotos. Tente com fotos mais nítidas ou cadastre a unidade à mão.",
  fallo: "O provedor de IA não respondeu. Tente de novo em alguns minutos.",
};

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "catalog_products" });
  if (!authz.ok) return authz.response;
  const orgId = authz.org.orgId;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  const limite = await checkRateLimit(`autoventa-carga-fotos:${orgId}`, LECTURAS_POR_HORA, 3600);
  if (!limite.allowed) {
    return fail("rate_limited", t("Muitas leituras seguidas. Espere alguns minutos e tente de novo."), 429, {
      requestId,
    });
  }

  const corpo = await lerCorpoComTeto(req, FOTOS_POR_LECTURA * TAMANHO_MAXIMO_DA_FOTO + 64 * 1024, {
    requestId,
    idioma: authz.user.idioma,
    acimaDoTeto: t("Envie até 5 fotos de até 5 MB cada uma."),
  });
  if (!corpo.ok) return corpo.response;
  const form = await corpo.corpo.formData().catch(() => null);
  if (!form) return fail("invalid_request", t("Falha ao processar o envio das fotos."), 400, { requestId });

  const arquivos = form.getAll("fotos").filter((f): f is File => f instanceof File);
  if (arquivos.length === 0) return fail("validation_failed", t("Envie ao menos uma foto."), 422, { requestId });
  if (arquivos.length > FOTOS_POR_LECTURA) {
    return fail("validation_failed", t("Envie até 5 fotos de até 5 MB cada uma."), 422, { requestId });
  }

  const fotos: FotoParaLeer[] = [];
  for (const arquivo of arquivos) {
    if (arquivo.size > TAMANHO_MAXIMO_DA_FOTO) {
      return fail("payload_too_large", t("A foto precisa ter até 5 MB."), 413, { requestId });
    }
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    // O formato sai da assinatura dos bytes, a mesma régua das fotos do catálogo:
    // a unidade vai ser criada com estas mesmas fotos.
    const mime = farejarTipo(bytes);
    if (!mime) return fail("unsupported_media_type", t("A foto precisa ser JPG ou PNG."), 415, { requestId });
    fotos.push({ bytes, mime });
  }
  const textoBruto = form.get("texto");
  const texto = typeof textoBruto === "string" ? textoBruto.slice(0, TEXTO_MAXIMO) : "";

  const resultado = await leerFotosDelAuto({
    pool: getSkillsPool(),
    cfg: llmEdgeConfigFromEnv(env),
    tenantId: orgId,
    fotos,
    texto,
  });
  if (!resultado.ok) {
    return ok(
      { leida: false, motivo: resultado.motivo, mensaje: t(MENSAJE_POR_MOTIVO[resultado.motivo]) },
      { requestId },
    );
  }
  return ok({ leida: true, borrador: resultado.borrador }, { requestId });
}
