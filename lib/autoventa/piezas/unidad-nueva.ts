/**
 * La unidad que entra al stock hace su post y su historia (fork AutoVenta, F4).
 *
 * Quedan en borrador en el calendario, con la imagen y el copy. La imagen no
 * depende de la IA: si el modelo falla o se llegó al tope de gasto, el borrador
 * sale igual con un texto armado con los datos de la unidad.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import { precoSemCentavosZerados } from "@/lib/autoventa/catalogo-web";
import { redactarTanda, type Conexion } from "@/lib/autoventa/contenido/redactar";
import { lunesDe, semanasDe, type Textos } from "@/lib/autoventa/contenido/reglas";
import { leerFicha, type Ficha } from "@/lib/autoventa/ficha";
import { logger } from "@/lib/logger";

import { borrarPiezas, datosDe, guardarPieza, leerUnidad, muestraPrecio, reunirMaterial, type UnidadParaPieza } from "./archivo";
import { diaParaLaUnidad, horarioDe, MEDIDAS, varianteDe, type FormatoDePieza } from "./reglas";
import { SQL_TOMAR_UNIDADES } from "./sql";

export const PILAR_DE_UNIDAD = "Unidad nueva";
const FORMATOS = Object.keys(MEDIDAS) as FormatoDePieza[];

/** El texto sin IA: solo lo que está cargado, sin adjetivos. */
export function textoDeRespaldo(u: UnidadParaPieza, precio: string | null, ficha: Ficha): Textos {
  const { nombre, datos } = datosDe(u);
  const renglones = [`Ingresó ${nombre}.`, datos.join(" · "), precio, ficha.contenido.llamado_a_la_accion ?? "Escribinos y te contamos más."];
  return {
    gancho: `Ingresó ${nombre}`.slice(0, 300),
    guion: [nombre, ...datos].join("\n"),
    copy: renglones.filter(Boolean).join("\n\n").slice(0, 2200),
    grabacion: { plano: "La pieza ya está armada.", lugar: "No hace falta grabar.", que_mostrar: "La foto de tapa de la unidad." },
  };
}

async function escribir(c: Conexion, ficha: Ficha, u: UnidadParaPieza, conPrecio: boolean, huso: string, cuando: string): Promise<Textos> {
  const precio = conPrecio && u.precio_cents > 0 ? precoSemCentavosZerados(u.precio_cents, u.moneda) : null;
  const respaldo = textoDeRespaldo(u, precio, ficha);
  if (!ficha.marca.tono) return respaldo;
  try {
    const lugares = [{ n: 1, prevista_para: cuando, formato: "post" as const, pilar: `${PILAR_DE_UNIDAD} en el stock: presentá la unidad U1` }];
    const r = await redactarTanda(c, ficha, {
      lugares,
      semana: lugares,
      unidades: [{ ...u, precio_cents: conPrecio ? u.precio_cents : 0 }],
      evitar: [],
      huso,
    });
    // Sin unidad elegida, el control no comparó los números del texto con los del auto.
    if (!r?.[0] || r[0].product_id !== u.id) return respaldo;
    const { gancho, guion, copy, grabacion } = r[0];
    return { gancho, guion, copy, grabacion };
  } catch (err) {
    logger.warn("[autoventa/piezas] copy sin IA", {
      organizationId: c.tenantId,
      error: err instanceof Error ? err.message : String(err),
    });
    return respaldo;
  }
}

async function crearBorradores(c: Conexion, admin: SupabaseClient, productId: string, huso: string, ahora: Date): Promise<boolean> {
  const org = c.tenantId;
  const [unidad, leida] = await Promise.all([leerUnidad(admin, org, productId), leerFicha(admin, org)]);
  if (!leida.ok) throw new Error("ficha_no_leida");
  if (!unidad?.disponible) return false;
  const material = await reunirMaterial(admin, org, unidad, leida.marcaDelSistema);
  if (!material) return false;

  const { rows } = await c.pool.query<{ dia: string }>(
    `select distinct to_char(prevista_para at time zone $2, 'YYYY-MM-DD') as dia from public.autoventa_publicaciones
      where organization_id = $1 and origen = 'unidad' and estado <> 'descartada' and prevista_para > now()`,
    [org, huso],
  );
  const dia = diaParaLaUnidad(ahora, huso, semanasDe(ahora, huso).proxima, new Set(rows.map((r) => r.dia)));
  const textos = await escribir(c, leida.ficha, unidad, await muestraPrecio(admin, org), huso, horarioDe(dia, "post", huso));

  const variante = varianteDe(productId);
  const guardadas: { id: string; formato: FormatoDePieza; archivo: string; pieza: unknown }[] = [];
  const cliente = await c.pool.connect();
  try {
    for (const formato of FORMATOS) {
      const id = randomUUID();
      guardadas.push({ id, formato, ...(await guardarPieza(admin, { org, publicacionId: id, formato, variante, material })) });
    }
    await cliente.query("begin");
    for (const g of guardadas) {
      await cliente.query(
        `insert into public.autoventa_publicaciones
           (id, organization_id, semana, prevista_para, formato, pilar, gancho, guion, copy, grabacion, product_id, origen, archivos, pieza)
         values ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, 'unidad', array[$12::text], $13::jsonb)`,
        [g.id, org, lunesDe(dia), horarioDe(dia, g.formato, huso), g.formato, PILAR_DE_UNIDAD, textos.gancho, textos.guion, textos.copy,
          JSON.stringify(textos.grabacion), productId, g.archivo, JSON.stringify(g.pieza)],
      );
    }
    await cliente.query(`update public.autoventa_piezas_de_unidad set estado = 'hecha' where product_id = $1`, [productId]);
    await cliente.query("commit");
    return true;
  } catch (err) {
    await cliente.query("rollback").catch(() => undefined);
    await borrarPiezas(admin, guardadas.map((g) => g.archivo));
    throw err;
  } finally {
    cliente.release();
  }
}

/** Una pasada para una agencia. Devuelve cuántas unidades quedaron con su borrador. */
export async function borradoresDeUnidadesNuevas(
  c: Conexion,
  admin: SupabaseClient,
  e: { huso: string; cuantas: number; ahora?: Date },
): Promise<number> {
  const { rows } = await c.pool.query<{ product_id: string }>(SQL_TOMAR_UNIDADES, [c.tenantId, e.cuantas]);
  let hechas = 0;
  // De a una: dos a la vez elegirían el mismo día.
  for (const { product_id } of rows) {
    try {
      if (await crearBorradores(c, admin, product_id, e.huso, e.ahora ?? new Date())) hechas += 1;
      // Dejó de estar disponible o no tiene una foto que se pueda usar.
      else await c.pool.query(`update public.autoventa_piezas_de_unidad set estado = 'fallo' where product_id = $1`, [product_id]);
    } catch (err) {
      logger.error("[autoventa/piezas] unidad sin pieza", {
        organizationId: c.tenantId,
        productId: product_id,
        error: err instanceof Error ? err.message : String(err),
      });
      await c.pool.query(`update public.autoventa_piezas_de_unidad set estado = 'fallo' where product_id = $1`, [product_id]).catch(() => undefined);
    }
  }
  return hechas;
}
