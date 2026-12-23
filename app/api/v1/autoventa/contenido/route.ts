/**
 * El calendario de contenido de la agencia (fork AutoVenta, F3, migración 9913).
 *
 * GET  — `?semana=YYYY-MM-DD` (un lunes; sin ella, la que viene): las
 *        publicaciones, cómo está la generación y qué le falta a la ficha.
 * POST — `{ semana }`: genera la semana en curso o la que viene. Gerente para
 *        arriba. Espera a que termine; la pantalla consulta el GET mientras tanto.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { controlarTextos, lunesDe, MINUTOS_DE_GENERACION, semanasDe, type Formato, type Grabacion } from "@/lib/autoventa/contenido/reglas";
import { generarSemana } from "@/lib/autoventa/contenido/semana";
import { conexionDe, husoDe } from "@/lib/autoventa/contenido/servidor";
import { leerFicha } from "@/lib/autoventa/ficha";
import { BUCKET_DE_PIEZAS } from "@/lib/autoventa/piezas/archivo";
import { trabaParaPublicar } from "@/lib/autoventa/piezas/reglas";
import { cuentasDeInstagram } from "@/lib/channels/social/autoventa-publicaciones";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { diaValido } from "@/lib/operacao/regras";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const esLunes = (s: string) => diaValido(s) && lunesDe(s) === s;

type Fila = {
  id: string;
  prevista_para: string;
  formato: string;
  pilar: string;
  gancho: string;
  guion: string;
  copy: string;
  grabacion: Grabacion;
  product_id: string | null;
  estado: string;
  comentarios: { texto: string; en: string }[];
  aprobada_en: string | null;
  updated_at: string;
  origen: "semana" | "unidad";
  archivos: string[];
  envio_error: string | null;
  envio_detalle: string | null;
  publicada_url: string | null;
};

/** Los links para ver las imágenes. Si el Storage no contesta, la semana se muestra igual, sin ellas. */
async function firmarPiezas(org: string, filas: Fila[]): Promise<Map<string, string>> {
  const rutas = filas.flatMap((f) => f.archivos.filter((a) => a.startsWith(`${org}/${f.id}/`)));
  if (rutas.length === 0) return new Map();
  const { data } = await createAdminClient().storage.from(BUCKET_DE_PIEZAS).createSignedUrls(rutas, 3600);
  return new Map((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [])));
}

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const t = (s: string) => traduzir(s, authz.user.idioma);
  const org = authz.org.orgId;

  const huso = await husoDe(org);
  const semanas = semanasDe(new Date(), huso);
  const semana = req.nextUrl.searchParams.get("semana") ?? semanas.proxima;
  if (!esLunes(semana)) return fail("validation_failed", t("Semana inválida."), 422, { requestId });

  const db = await createClient();
  const [ficha, generacion, publicaciones, config, cuentas, porRevisar] = await Promise.all([
    leerFicha(db, org),
    db
      .from("autoventa_contenido_semanas")
      .select("estado, error, iniciada_en")
      .eq("organization_id", org)
      .eq("semana", semana)
      .maybeSingle(),
    db
      .from("autoventa_publicaciones")
      .select(
        "id, prevista_para, formato, pilar, gancho, guion, copy, grabacion, product_id, estado, comentarios, aprobada_en, updated_at, origen, archivos, envio_error, envio_detalle, publicada_url",
      )
      .eq("organization_id", org)
      .eq("semana", semana)
      .order("prevista_para", { ascending: true })
      .order("id", { ascending: true }),
    db
      .from("autoventa_publicacion")
      .select("publicar, borradores, channel_session_id")
      .eq("organization_id", org)
      .maybeSingle(),
    cuentasDeInstagram(createAdminClient(), org).catch(() => []),
    db
      .from("autoventa_publicaciones")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org)
      .eq("semana", semanas.actual)
      .eq("estado", "borrador")
      .gt("prevista_para", new Date().toISOString()),
  ]);
  if (generacion.error || publicaciones.error || config.error) {
    logger.error("[autoventa/contenido] no se pudo leer", { requestId, organizationId: org });
    return fail("internal_error", t("Não foi possível carregar o conteúdo."), 500, { requestId });
  }

  const filas = (publicaciones.data ?? []) as unknown as Fila[];
  const ids = [...new Set(filas.flatMap((f) => (f.product_id ? [f.product_id] : [])))];
  const unidades = new Map<string, { nome: string; precio_cents: number; kilometros: number | null }>();
  if (ids.length > 0) {
    const [productos, detalles] = await Promise.all([
      db.from("catalog_products").select("id, nome, preco_cents").eq("organization_id", org).in("id", ids),
      db.from("catalog_vehicle_details").select("product_id, kilometros").eq("organization_id", org).in("product_id", ids),
    ]);
    if (productos.error || detalles.error) {
      return fail("internal_error", t("Não foi possível carregar o conteúdo."), 500, { requestId });
    }
    const km = new Map((detalles.data ?? []).map((d) => [d.product_id, d.kilometros]));
    for (const p of productos.data ?? []) {
      unidades.set(p.id, { nome: p.nome, precio_cents: p.preco_cents, kilometros: km.get(p.id) ?? null });
    }
  }
  const firmadas = await firmarPiezas(org, filas);
  const publicar = config.data?.publicar ?? false;
  const cuentaId = config.data?.channel_session_id ?? null;
  const prendida = publicar && cuentaId !== null;
  const ahora = new Date();
  const palabrasNo = ficha.ok ? ficha.ficha.marca.palabras_no : [];

  const g = generacion.data as { estado: string; error: string | null; iniciada_en: string } | null;
  // Una generación que se cortó no deja la pantalla esperando para siempre.
  const colgada = g?.estado === "generando" && Date.now() - Date.parse(g.iniciada_en) > MINUTOS_DE_GENERACION * 60_000;
  return ok(
    {
      semana,
      semanas,
      huso,
      generacion: g ? { estado: colgada ? "fallo" : g.estado, error: g.error ? t(g.error) : null } : null,
      faltantes: ficha.ok ? ficha.faltantes.contenido : ficha.error.campo ? [ficha.error.campo] : [],
      por_revisar: porRevisar.count ?? 0,
      publicacion: { publicar, borradores: config.data?.borradores ?? true, cuenta: cuentaId, cuentas },
      publicaciones: filas.map(({ product_id, archivos, ...f }) => {
        const u = product_id ? (unidades.get(product_id) ?? null) : null;
        return {
          ...f,
          unidad: u?.nome ?? null,
          avisos: controlarTextos(f, u, palabrasNo),
          tiene_pieza: archivos.length > 0,
          imagen: archivos[0] ? (firmadas.get(archivos[0]) ?? null) : null,
          traba: trabaParaPublicar({ ...f, formato: f.formato as Formato, archivos: archivos.length }, prendida, ahora),
        };
      }),
    },
    { requestId },
  );
}

const esquemaPost = z.object({ semana: z.string().refine(esLunes) }).strict();

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "organizations" });
  if (!authz.ok) return authz.response;
  const t = (s: string) => traduzir(s, authz.user.idioma);
  const org = authz.org.orgId;

  const cuerpo = esquemaPost.safeParse(await req.json().catch(() => null));
  const huso = await husoDe(org);
  const { actual, proxima } = semanasDe(new Date(), huso);
  if (!cuerpo.success || (cuerpo.data.semana !== actual && cuerpo.data.semana !== proxima)) {
    return fail("validation_failed", t("Só dá para gerar a semana em curso ou a próxima."), 422, { requestId });
  }

  const { semana } = cuerpo.data;
  const r = await generarSemana(conexionDe(org), await createClient(), { semana, huso, origen: "manual" });
  if (r.ok) {
    await audit({
      action: "autoventa_contenido.week_generated",
      actorUserId: authz.user.id,
      organizationId: org,
      resourceType: "autoventa_contenido_semanas",
      resourceId: null,
      requestId,
      metadata: { semana, creadas: r.creadas, origen: "manual" },
    });
    return ok({ semana, creadas: r.creadas }, { requestId });
  }
  switch (r.motivo) {
    case "ficha_incompleta":
      return fail("validation_failed", t("Complete a ficha da agência para gerar o conteúdo."), 422, {
        requestId,
        details: { faltantes: r.faltantes },
      });
    case "sin_lugar":
      return fail("validation_failed", t("Não sobram dias nesta semana, ou a ficha pede zero publicações."), 422, { requestId });
    case "ya_generada":
      return fail("state_conflict", t("Esta semana já foi gerada ou está sendo gerada agora."), 409, { requestId });
    case "fallo":
      return fail("internal_error", t(r.frase), 502, { requestId });
  }
}
