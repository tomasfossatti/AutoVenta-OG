/**
 * A ficha da agência (F1 do plano de 30 dias, migration 9909).
 *
 * A ÚNICA porta de leitura e escrita de `autoventa_fichas`: as fases que usam
 * os dados da agência (calendário de conteúdo, peças, catálogo web, alta e
 * pauta) chamam `leerFicha` e nunca leem a tabela direto —
 * `tests/unit/autoventa-ficha.test.ts` confere isso no código.
 *
 * Logo e cor principal NÃO moram na ficha: vêm de
 * `organizations.settings.branding` (tela Marca, só admin), lidos com o mesmo
 * `marcaDaOrganizacaoDeSettings` do resto do sistema, para o logo do catálogo,
 * das peças e da tela nunca divergirem.
 *
 * Todo campo é opcional: a ficha se completa aos poucos, e `faltantesPorFase`
 * diz o que falta para cada parte funcionar. Texto vazio conta como ausente.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { marcaDaOrganizacaoDeSettings } from "@/lib/branding/organizacao";
import { baseDoStorage, urlPublicaDoLogo } from "@/lib/branding/logo";
import { ehHexValido } from "@/lib/branding/rampa";
import { ehOperante } from "@/lib/organizacao/operante";

export const SECCIONES = ["marca", "negocio", "canales", "contenido", "pauta"] as const;
export type Seccion = (typeof SECCIONES)[number];

/** "" e só espaços viram `undefined`: campo apagado na tela é campo ausente. */
const vacioComoAusente = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const texto = (max: number) => z.preprocess(vacioComoAusente, z.string().trim().max(max).optional());
const lista = (maxItems: number, maxLargo: number) =>
  z
    .array(z.string().trim().max(maxLargo))
    .max(maxItems)
    .transform((xs) => xs.filter((x) => x !== ""))
    .optional();
const numero = (min: number, max: number) =>
  z.preprocess(vacioComoAusente, z.coerce.number().min(min).max(max).optional());

export const FORMATOS = ["reel", "post", "carrusel", "historia"] as const;
export const QUE_VENDE = ["0km", "usados", "ambos"] as const;
export const MONEDAS = ["ARS", "USD"] as const;

const color = z.preprocess(
  (v) => (typeof v === "string" ? (vacioComoAusente(v.trim().toLowerCase()) as unknown) : v),
  z.string().refine(ehHexValido, "Usá un color en formato #rrggbb").optional(),
);
/** Casilla: sin marcar es ausente, para que "no" y "nunca lo dijo" sean lo mismo. */
const casilla = z.preprocess((v) => (v === true ? true : v === false || v === "" ? undefined : v), z.literal(true).optional());

export const esquemaMarca = z
  .object({
    /** El color de detalles del catálogo web. */
    color_acento: color,
    /** Lo que va detrás del logo en el catálogo web. */
    color_fondo: color,
    tipografia_titulos: texto(60),
    tipografia_texto: texto(60),
    tono: texto(240),
    palabras_si: lista(30, 40),
    palabras_no: lista(30, 40),
  })
  .strict();

export const esquemaNegocio = z
  .object({
    zona_de_venta: lista(30, 80),
    direccion: texto(200),
    horarios: texto(300),
    que_vende: z.preprocess(vacioComoAusente, z.enum(QUE_VENDE).optional()),
    tipos_de_unidad: lista(12, 40),
    rango_de_precios: texto(120),
    financia: casilla,
    toma_usados: casilla,
    garantia_escrita: casilla,
  })
  .strict();

/** Con código de país; los espacios, guiones y paréntesis se limpian. */
const telefono = z.preprocess(
  (v) => (typeof v === "string" ? vacioComoAusente(v.replace(/[\s()-]/g, "")) : v),
  z
    .string()
    .regex(/^\+[1-9][0-9]{7,14}$/, "Escribí el teléfono con código de país, por ejemplo +5492991234567")
    .optional(),
);

export const esquemaCanales = z
  .object({
    instagram: z.preprocess(
      (v) => (typeof v === "string" ? vacioComoAusente(v.trim().replace(/^@/, "")) : v),
      z
        .string()
        .regex(/^[A-Za-z0-9._]{1,30}$/, "Usá solo el usuario de Instagram, sin espacios")
        .optional(),
    ),
    facebook: texto(200),
    /** El número que va en las publicaciones de Marketplace; vacío, el del catálogo web. */
    whatsapp_ventas: telefono,
    sesion_whatsapp_ia: z.preprocess(vacioComoAusente, z.string().uuid().optional()),
    derivacion_nombre: texto(80),
    derivacion_telefono: telefono,
    derivacion_horario: texto(200),
  })
  .strict();

export const esquemaContenido = z
  .object({
    pilares: lista(10, 80),
    formatos: z
      .array(z.enum(FORMATOS))
      .max(FORMATOS.length)
      .transform((xs) => [...new Set(xs)])
      .optional(),
    publicaciones_por_semana: z.preprocess(vacioComoAusente, z.coerce.number().int().min(0).max(21).optional()),
    llamado_a_la_accion: texto(160),
    quien_aprueba: texto(80),
  })
  .strict();

export const esquemaPauta = z
  .object({
    moneda: z.preprocess(vacioComoAusente, z.enum(MONEDAS).optional()),
    inversion_mensual: numero(0, 1_000_000_000),
    costo_por_conversacion_max: numero(0, 100_000_000),
    frecuencia_max: numero(1, 20),
    reporte_a: z.array(z.string().trim().email("Escribí un correo válido")).max(5).optional(),
  })
  .strict();

export const ESQUEMAS = {
  marca: esquemaMarca,
  negocio: esquemaNegocio,
  canales: esquemaCanales,
  contenido: esquemaContenido,
  pauta: esquemaPauta,
} as const;

export type Ficha = {
  marca: z.infer<typeof esquemaMarca>;
  negocio: z.infer<typeof esquemaNegocio>;
  canales: z.infer<typeof esquemaCanales>;
  contenido: z.infer<typeof esquemaContenido>;
  pauta: z.infer<typeof esquemaPauta>;
};

export const FICHA_VACIA: Ficha = { marca: {}, negocio: {}, canales: {}, contenido: {}, pauta: {} };

/** O que vem da tela Marca: lido, nunca gravado por aqui. */
export type MarcaDelSistema = { logoUrl: string | null; colorPrincipal: string | null };

/** As partes que leem a ficha, e o que cada uma precisa. */
export const PARTES = ["contenido", "catalogo", "agente", "pauta"] as const;
export type Parte = (typeof PARTES)[number];
/** `seccion.campo`, ou `marca_del_sistema.logo` / `.color` para o que se edita em Marca. */
export type CampoFaltante = string;

type Requisito = { campo: CampoFaltante; tem: (f: Ficha, m: MarcaDelSistema) => boolean };
const lleno = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== "");

const REQUISITOS: Record<Parte, Requisito[]> = {
  contenido: [
    { campo: "marca.tono", tem: (f) => lleno(f.marca.tono) },
    { campo: "contenido.pilares", tem: (f) => lleno(f.contenido.pilares) },
    { campo: "contenido.formatos", tem: (f) => lleno(f.contenido.formatos) },
    { campo: "contenido.publicaciones_por_semana", tem: (f) => lleno(f.contenido.publicaciones_por_semana) },
    { campo: "contenido.quien_aprueba", tem: (f) => lleno(f.contenido.quien_aprueba) },
  ],
  catalogo: [
    { campo: "marca_del_sistema.logo", tem: (_f, m) => lleno(m.logoUrl) },
    { campo: "marca_del_sistema.color", tem: (_f, m) => lleno(m.colorPrincipal) },
    { campo: "negocio.direccion", tem: (f) => lleno(f.negocio.direccion) },
    { campo: "negocio.horarios", tem: (f) => lleno(f.negocio.horarios) },
    { campo: "canales.sesion_whatsapp_ia", tem: (f) => lleno(f.canales.sesion_whatsapp_ia) },
  ],
  agente: [
    { campo: "negocio.zona_de_venta", tem: (f) => lleno(f.negocio.zona_de_venta) },
    { campo: "negocio.horarios", tem: (f) => lleno(f.negocio.horarios) },
    { campo: "negocio.que_vende", tem: (f) => lleno(f.negocio.que_vende) },
    { campo: "canales.derivacion_nombre", tem: (f) => lleno(f.canales.derivacion_nombre) },
    { campo: "canales.derivacion_telefono", tem: (f) => lleno(f.canales.derivacion_telefono) },
  ],
  pauta: [
    { campo: "pauta.inversion_mensual", tem: (f) => lleno(f.pauta.inversion_mensual) },
    { campo: "pauta.costo_por_conversacion_max", tem: (f) => lleno(f.pauta.costo_por_conversacion_max) },
    { campo: "pauta.frecuencia_max", tem: (f) => lleno(f.pauta.frecuencia_max) },
    { campo: "pauta.reporte_a", tem: (f) => lleno(f.pauta.reporte_a) },
  ],
};

export function faltantesPorFase(ficha: Ficha, marca: MarcaDelSistema): Record<Parte, CampoFaltante[]> {
  const out = {} as Record<Parte, CampoFaltante[]>;
  for (const parte of PARTES) {
    out[parte] = REQUISITOS[parte].filter((r) => !r.tem(ficha, marca)).map((r) => r.campo);
  }
  return out;
}

/** Erro que nomeia o campo: `seccion.campo` e a frase para a pessoa. */
export type ErrorDeCampo = { campo: string; mensaje: string };

function primerError(seccion: Seccion, error: z.ZodError): ErrorDeCampo {
  const issue = error.issues[0];
  const ruta = issue?.path?.filter((p) => typeof p === "string").join(".");
  const campo = ruta ? `${seccion}.${ruta}` : seccion;
  const mensaje =
    issue?.code === "unrecognized_keys"
      ? `Campo desconocido en ${seccion}: ${issue.keys.join(", ")}`
      : (issue?.message ?? "Dato inválido");
  return { campo, mensaje };
}

/** Valida uma seção (a tela, o script de carga e a rota usam esta mesma função). */
export function validarSeccion(
  seccion: Seccion,
  datos: unknown,
): { ok: true; datos: Ficha[Seccion] } | { ok: false; error: ErrorDeCampo } {
  const r = ESQUEMAS[seccion].safeParse(datos ?? {});
  return r.success ? { ok: true, datos: r.data } : { ok: false, error: primerError(seccion, r.error) };
}

export function esSeccion(v: unknown): v is Seccion {
  return typeof v === "string" && (SECCIONES as readonly string[]).includes(v);
}

export type FichaLeida =
  | { ok: true; ficha: Ficha; marcaDelSistema: MarcaDelSistema; faltantes: Record<Parte, CampoFaltante[]>; guardada: boolean }
  | { ok: false; error: ErrorDeCampo | { campo: null; mensaje: string } };

/** A marca da tela Marca, em URL pública pronta para `<img>`. */
export function marcaDelSistemaDeSettings(settings: unknown, base = baseDoStorage()): MarcaDelSistema {
  const m = marcaDaOrganizacaoDeSettings(settings);
  return {
    logoUrl: m?.logo_path && base ? urlPublicaDoLogo(m.logo_path, base) : null,
    colorPrincipal: m?.accent_hex ?? null,
  };
}

export async function leerFicha(db: SupabaseClient, organizationId: string): Promise<FichaLeida> {
  const [fila, org] = await Promise.all([
    db
      .from("autoventa_fichas")
      .select("marca, negocio, canales, contenido, pauta")
      .eq("organization_id", organizationId)
      .maybeSingle(),
    db.from("organizations").select("settings").eq("id", organizationId).maybeSingle(),
  ]);
  if (fila.error) return { ok: false, error: { campo: null, mensaje: "No se pudo leer la ficha de la agencia." } };
  if (org.error || !org.data) return { ok: false, error: { campo: null, mensaje: "No se encontró la organización." } };

  const ficha: Ficha = { ...FICHA_VACIA };
  if (fila.data) {
    for (const seccion of SECCIONES) {
      const v = validarSeccion(seccion, (fila.data as Record<string, unknown>)[seccion]);
      if (!v.ok) return { ok: false, error: v.error };
      (ficha as Record<Seccion, unknown>)[seccion] = v.datos;
    }
  }
  const marcaDelSistema = marcaDelSistemaDeSettings((org.data as { settings?: unknown }).settings);
  return { ok: true, ficha, marcaDelSistema, faltantes: faltantesPorFase(ficha, marcaDelSistema), guardada: !!fila.data };
}

/** Las agencias operantes que ya tienen ficha, con su huso: a quiénes recorre el cron de contenido. */
export async function agenciasConFicha(admin: SupabaseClient): Promise<{ id: string; timezone: string | null }[] | null> {
  const { data, error } = await admin
    .from("autoventa_fichas")
    .select("organization_id, organizations!inner(timezone, status)")
    .order("organization_id", { ascending: true })
    .limit(1000);
  if (error) return null;
  return (data as unknown as { organization_id: string; organizations: { timezone: string | null; status: string } }[])
    .filter((f) => ehOperante(f.organizations.status))
    .map((f) => ({ id: f.organization_id, timezone: f.organizations.timezone }));
}

export type ResultadoDeGuardar =
  | { ok: true; datos: Ficha[Seccion] }
  | { ok: false; motivo: "invalido"; error: ErrorDeCampo }
  | { ok: false; motivo: "sin_permiso" | "error" };

/**
 * Grava UMA seção, sem tocar nas outras. Com o cliente da sessão, a RLS decide
 * quem pode (gerente para cima); o script de carga usa o de serviço.
 */
export async function guardarSeccion(
  db: SupabaseClient,
  organizationId: string,
  seccion: Seccion,
  datos: unknown,
  usuarioId: string | null,
): Promise<ResultadoDeGuardar> {
  const v = validarSeccion(seccion, datos);
  if (!v.ok) return { ok: false, motivo: "invalido", error: v.error };

  const { error } = await db
    .from("autoventa_fichas")
    .upsert(
      { organization_id: organizationId, [seccion]: v.datos, updated_by: usuarioId },
      { onConflict: "organization_id" },
    );
  if (error) {
    // 42501 = RLS recusou (quem não é gerente). Sem linha visível, o upsert
    // também cai em 42501 pela política de INSERT.
    return { ok: false, motivo: error.code === "42501" ? "sin_permiso" : "error" };
  }
  return { ok: true, datos: v.datos };
}
