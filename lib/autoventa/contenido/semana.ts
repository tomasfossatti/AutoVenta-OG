/**
 * Generar la semana y pedir otra versión: la parte que habla con la base
 * (fork AutoVenta, F3, migración 9913). El cron y el botón usan la misma
 * función, y `autoventa_contenido_semanas` decide quién genera: una fila por
 * agencia y semana, con el número de intento como contraseña para grabar.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  LlmBudgetExceededError,
  LlmModelNotEnabledError,
  LlmProviderUnknownError,
} from "@/lib/agent-engine/edge/llm/run-model-call";
import { leerFicha } from "@/lib/autoventa/ficha";
import { logger } from "@/lib/logger";

import { redactarOtraVersion, redactarTanda, type Conexion, type Redactada } from "./redactar";
import {
  MAX_VERSIONES,
  POR_OLEADA,
  POR_TANDA,
  repartir,
  type Formato,
  type Grabacion,
  type Unidad,
} from "./reglas";
import { SQL_RECLAMAR } from "./reclamo";

const MAX_UNIDADES = 12;

const SELECT_UNIDAD = `
  select p.id, p.nome as nombre, d.condicion, d.anio, d.kilometros, d.combustible, d.transmision, d.color,
         p.preco_cents::float8 as precio_cents, p.moeda as moneda, d.tipo_de_precio
    from public.catalog_products p
    join public.catalog_vehicle_details d on d.product_id = p.id and d.organization_id = p.organization_id
   where p.organization_id = $1`;

/** Primero lo que no salió la semana pasada, después lo más nuevo con fotos. */
async function unidadesParaMostrar(c: Conexion, semana: string): Promise<Unidad[]> {
  const { rows } = await c.pool.query<Unidad>(
    `${SELECT_UNIDAD}
       and p.ativo and d.estado = 'disponible' and (not p.controla_estoque or p.quantidade > 0)
     order by exists (select 1 from public.autoventa_publicaciones a
                       where a.organization_id = p.organization_id and a.product_id = p.id
                         and a.semana = $2::date and a.estado <> 'descartada'),
              (cardinality(p.fotos) > 0) desc, p.created_at desc
     limit ${MAX_UNIDADES}`,
    [c.tenantId, semanaAnterior(semana)],
  );
  return rows;
}

function semanaAnterior(semana: string): string {
  return new Date(Date.parse(`${semana}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
}

/** Toma la semana, o devuelve null si ya está hecha, en curso o sin intentos. */
async function reclamar(c: Conexion, semana: string, origen: "manual" | "cron"): Promise<number | null> {
  const { rows } = await c.pool.query<{ intentos: number }>(
    SQL_RECLAMAR,
    [c.tenantId, semana, origen],
  );
  return rows[0]?.intentos ?? null;
}

async function guardar(
  c: Conexion,
  semana: string,
  intento: number,
  piezas: (Redactada & { prevista_para: string; formato: Formato; pilar: string })[],
): Promise<boolean> {
  const cliente = await c.pool.connect();
  try {
    await cliente.query("begin");
    const { rowCount } = await cliente.query(
      `update public.autoventa_contenido_semanas set estado = 'lista', terminada_en = now()
        where organization_id = $1 and semana = $2::date and intentos = $3 and estado = 'generando'`,
      [c.tenantId, semana, intento],
    );
    if (rowCount !== 1) {
      await cliente.query("rollback");
      return false;
    }
    for (const p of piezas) {
      await cliente.query(
        `insert into public.autoventa_publicaciones
           (organization_id, semana, prevista_para, formato, pilar, gancho, guion, copy, grabacion, product_id)
         values ($1, $2::date, $3, $4, $5, $6, $7, $8, $9::jsonb,
                 (select id from public.catalog_products where organization_id = $1 and id = $10::uuid))`,
        [c.tenantId, semana, p.prevista_para, p.formato, p.pilar, p.gancho, p.guion, p.copy, JSON.stringify(p.grabacion), p.product_id],
      );
    }
    await cliente.query("commit");
    return true;
  } catch (err) {
    await cliente.query("rollback").catch(() => undefined);
    throw err;
  } finally {
    cliente.release();
  }
}

/** Claves en portugués: la pantalla las traduce con `lib/i18n/autoventa-contenido.ts`. */
export const FALLA_DE_PRESUPUESTO = "A organização chegou ao limite de gasto com IA.";
export const FALLA_DE_MODELO = "O modelo de IA configurado não está disponível. Revise em IA › Provedores.";
export const FALLA_DE_REDACCION = "A IA não devolveu todas as publicações. Tente de novo.";
export const FALLA_GENERICA = "Não foi possível gerar o conteúdo. Tente de novo em alguns minutos.";

export function fraseDeLaFalla(err: unknown): string {
  if (err instanceof LlmBudgetExceededError) return FALLA_DE_PRESUPUESTO;
  if (err instanceof LlmProviderUnknownError || err instanceof LlmModelNotEnabledError) return FALLA_DE_MODELO;
  return FALLA_GENERICA;
}

export type ResultadoDeGenerar =
  | { ok: true; creadas: number }
  | { ok: false; motivo: "ficha_incompleta"; faltantes: string[] }
  | { ok: false; motivo: "sin_lugar" | "ya_generada" }
  | { ok: false; motivo: "fallo"; frase: string };

export async function generarSemana(
  c: Conexion,
  db: SupabaseClient,
  e: { semana: string; huso: string; origen: "manual" | "cron"; ahora?: Date },
): Promise<ResultadoDeGenerar> {
  const leida = await leerFicha(db, c.tenantId);
  if (!leida.ok) {
    if (leida.error.campo) return { ok: false, motivo: "ficha_incompleta", faltantes: [leida.error.campo] };
    return { ok: false, motivo: "fallo", frase: FALLA_GENERICA };
  }
  if (leida.faltantes.contenido.length > 0) {
    return { ok: false, motivo: "ficha_incompleta", faltantes: leida.faltantes.contenido };
  }
  const ficha = leida.ficha;
  const lugares = repartir({ semana: e.semana, ahora: e.ahora ?? new Date(), huso: e.huso, contenido: ficha.contenido });
  if (lugares.length === 0) return { ok: false, motivo: "sin_lugar" };

  const intento = await reclamar(c, e.semana, e.origen);
  if (intento === null) return { ok: false, motivo: "ya_generada" };

  try {
    const [unidades, previas] = await Promise.all([
      unidadesParaMostrar(c, e.semana),
      c.pool.query<{ gancho: string }>(
        `select gancho from public.autoventa_publicaciones
          where organization_id = $1 and semana between $2::date and $3::date order by prevista_para desc limit 21`,
        [c.tenantId, semanaAnterior(e.semana), e.semana],
      ),
    ]);
    const evitar = previas.rows.map((r) => r.gancho);
    const tandas = Array.from({ length: Math.ceil(lugares.length / POR_TANDA) }, (_, i) =>
      lugares.slice(i * POR_TANDA, (i + 1) * POR_TANDA),
    );
    const resultados: (Redactada[] | null)[] = [];
    for (let i = 0; i < tandas.length && !resultados.includes(null); i += POR_OLEADA) {
      const oleada = tandas.slice(i, i + POR_OLEADA);
      const nuevas = await Promise.all(
        oleada.map((t, k) =>
          redactarTanda(c, ficha, {
            lugares: t,
            semana: lugares,
            // Unidades distintas para cada una: escriben a la vez y no se ven entre sí.
            unidades: unidades.filter((_, j) => j % tandas.length === (i + k) % Math.max(unidades.length, 1)),
            evitar,
            huso: e.huso,
          }),
        ),
      );
      resultados.push(...nuevas);
      evitar.push(...nuevas.flatMap((r) => r ?? []).map((r) => r.gancho));
    }
    if (resultados.some((r) => r === null)) {
      await marcarFalla(c, e.semana, intento, FALLA_DE_REDACCION);
      return { ok: false, motivo: "fallo", frase: FALLA_DE_REDACCION };
    }
    const porNumero = new Map((resultados.flat() as Redactada[]).map((r) => [r.n, r]));
    const piezas = lugares.map((l) => ({ ...porNumero.get(l.n)!, ...l }));
    return (await guardar(c, e.semana, intento, piezas))
      ? { ok: true, creadas: piezas.length }
      : { ok: false, motivo: "ya_generada" };
  } catch (err) {
    const frase = fraseDeLaFalla(err);
    logger.error("[autoventa/contenido] semana no generada", {
      organizationId: c.tenantId,
      semana: e.semana,
      error: err instanceof Error ? err.message : String(err),
    });
    await marcarFalla(c, e.semana, intento, frase);
    return { ok: false, motivo: "fallo", frase };
  }
}

async function marcarFalla(c: Conexion, semana: string, intento: number, frase: string): Promise<void> {
  await c.pool.query(
    `update public.autoventa_contenido_semanas set estado = 'fallo', error = $4, terminada_en = now()
      where organization_id = $1 and semana = $2::date and intentos = $3 and estado = 'generando'`,
    [c.tenantId, semana, intento, frase],
  );
}

export type ResultadoDeOtraVersion =
  | { ok: true }
  | { ok: false; motivo: "no_encontrada" | "cambio" | "estado" | "tope" }
  | { ok: false; motivo: "fallo"; frase: string };

/** Rehace una publicación y graba solo esa fila, si nadie la tocó mientras tanto. */
export async function pedirOtraVersion(
  c: Conexion,
  db: SupabaseClient,
  e: { id: string; comentario: string; usuarioId: string; updatedAt: string },
): Promise<ResultadoDeOtraVersion> {
  const { rows } = await c.pool.query<{
    formato: Formato;
    pilar: string;
    gancho: string;
    guion: string;
    copy: string;
    grabacion: Grabacion;
    product_id: string | null;
    estado: string;
    versiones: number;
    vigente: boolean;
  }>(
    `select formato, pilar, gancho, guion, copy, grabacion, product_id, estado,
            jsonb_array_length(comentarios) as versiones, updated_at = $3::timestamptz as vigente
       from public.autoventa_publicaciones where organization_id = $1 and id = $2`,
    [c.tenantId, e.id, e.updatedAt],
  );
  const fila = rows[0];
  if (!fila) return { ok: false, motivo: "no_encontrada" };
  if (!fila.vigente) return { ok: false, motivo: "cambio" };
  if (fila.estado !== "borrador" && fila.estado !== "aprobada") return { ok: false, motivo: "estado" };
  if (fila.versiones >= MAX_VERSIONES) return { ok: false, motivo: "tope" };

  try {
    const leida = await leerFicha(db, c.tenantId);
    if (!leida.ok) return { ok: false, motivo: "fallo", frase: FALLA_GENERICA };
    const unidad = fila.product_id
      ? ((await c.pool.query<Unidad>(`${SELECT_UNIDAD} and p.id = $2`, [c.tenantId, fila.product_id])).rows[0] ?? null)
      : null;
    const textos = await redactarOtraVersion(c, leida.ficha, {
      formato: fila.formato,
      pilar: fila.pilar,
      actual: { gancho: fila.gancho, guion: fila.guion, copy: fila.copy, grabacion: fila.grabacion },
      unidad,
      comentario: e.comentario,
    });
    if (!textos) return { ok: false, motivo: "fallo", frase: FALLA_DE_REDACCION };
    const { rowCount } = await c.pool.query(
      `update public.autoventa_publicaciones
          set gancho = $4, guion = $5, copy = $6, grabacion = $7::jsonb,
              comentarios = comentarios || jsonb_build_array(jsonb_build_object('texto', $8::text, 'por', $9::text, 'en', now()))
        where organization_id = $1 and id = $2 and updated_at = $3::timestamptz and estado in ('borrador', 'aprobada')`,
      [c.tenantId, e.id, e.updatedAt, textos.gancho, textos.guion, textos.copy, JSON.stringify(textos.grabacion), e.comentario, e.usuarioId],
    );
    return rowCount === 1 ? { ok: true } : { ok: false, motivo: "cambio" };
  } catch (err) {
    logger.error("[autoventa/contenido] otra versión no generada", {
      organizationId: c.tenantId,
      publicacionId: e.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, motivo: "fallo", frase: fraseDeLaFalla(err) };
  }
}
