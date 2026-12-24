/**
 * Lo que queda escrito de una cotización — fork AutoVenta (migration 9915).
 *
 * El registro va ANTES de entregarle los números al modelo: el control del envío
 * compara contra estas filas, así que una cotización que no se pudo guardar no
 * se informa.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { firmaDeCodia, type UnidadParaCodia } from "./codia";
import type { Resultado } from "./cotizar";
import type { FuenteDeCotizacion } from "./fuente";

type ConNumeros = Extract<Resultado, { tipo: "cotizada" | "monto_excede" }>;

export async function guardarCotizacion(
  supabase: SupabaseClient,
  c: {
    organizationId: string;
    leadId: string;
    productId: string;
    fuente: FuenteDeCotizacion["nombre"];
    monto: number;
    resultado: ConNumeros;
  },
): Promise<{ ok: true; id: string } | { ok: false; mensaje: string }> {
  const { data, error } = await supabase
    .from("autoventa_cotizaciones")
    .insert({
      organization_id: c.organizationId,
      lead_id: c.leadId,
      product_id: c.productId,
      unidad: c.resultado.unidad,
      fuente: c.fuente,
      codia: c.resultado.codia,
      monto_cents: c.monto * 100,
      maximo_cents: c.resultado.maximo * 100,
      cuotas:
        c.resultado.tipo === "cotizada"
          ? c.resultado.cuotas.map((p) => ({ plazo: p.plazo, cuotas_cents: p.cuotas.map((n) => Math.round(n) * 100) }))
          : [],
    })
    .select("id")
    .single();
  if (error) return { ok: false, mensaje: error.message };
  return { ok: true, id: (data as { id: string }).id };
}

/** Deja el código en la unidad para no volver a buscar por nombre. */
export async function guardarCodia(
  supabase: SupabaseClient,
  organizationId: string,
  productId: string,
  fuente: FuenteDeCotizacion["nombre"],
  codia: number,
  unidad: UnidadParaCodia,
): Promise<string | null> {
  const { error } = await supabase
    .from("catalog_vehicle_details")
    .update({ codia, codia_para: firmaDeCodia(fuente, unidad) })
    .eq("organization_id", organizationId)
    .eq("product_id", productId);
  return error?.message ?? null;
}
