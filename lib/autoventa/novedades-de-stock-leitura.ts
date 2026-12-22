/**
 * FORK AUTOVENTA — etapa 4 del stock por fotos: lo que va al banco.
 *
 * Lee las unidades que se pueden elegir y las decisiones ya tomadas sobre las
 * novedades del grupo; aplica una novedad a una unidad (estado y/o precio) o la
 * ignora, y deja la decisión en `autoventa_novedades_de_stock` (migration 9912).
 *
 * Todo con el cliente de la SESIÓN: la RLS de `catalog_products`,
 * `catalog_vehicle_details`, `messages` y de la 9912 decide quién escribe. La
 * mensaje tiene que ser un texto de la conversación del grupo del stock de ESTA
 * organización; la unidad, de esta organización.
 *
 * El piso de precio del módulo de servicios (la seña fija de un servicio, como
 * en `PATCH /api/v1/products/:id`) lo cobra la ruta antes de llamar acá: leer
 * si el módulo está instalado pide service role, y este módulo no lo usa.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { fichasDosProdutos, MONEDAS_DEL_VEHICULO, type EstadoDelVehiculo, type MonedaDelVehiculo } from "@/lib/catalogo/vehiculo";

import { grupoElegido, sinPermiso } from "./grupo-del-stock";
import { UNIDADES_PARA_ELEGIR, type DecisionDeNovedad, type UnidadDelStock } from "./novedades-de-stock";

/** Las unidades activas con ficha de vehículo: las que una novedad puede tocar. */
export async function leerUnidades(db: SupabaseClient, orgId: string): Promise<UnidadDelStock[]> {
  const { data, error } = await db
    .from("catalog_products")
    .select("id, nome, marca, preco_cents, moeda")
    .eq("organization_id", orgId)
    .eq("ativo", true)
    .order("nome", { ascending: true })
    .limit(UNIDADES_PARA_ELEGIR);
  if (error) throw new Error(`catalog_products: ${error.message}`);
  const productos = (data ?? []) as { id: string; nome: string; marca: string | null; preco_cents: number; moeda: string }[];
  const fichas = await fichasDosProdutos(
    db,
    orgId,
    productos.map((p) => p.id),
  );
  const unidades: UnidadDelStock[] = [];
  for (const p of productos) {
    const f = fichas.get(p.id);
    if (!f) continue;
    unidades.push({
      id: p.id,
      nombre: p.nome,
      marca: p.marca,
      modelo: f.modelo,
      version: f.version,
      anio: f.anio,
      estado: f.estado,
      precioCents: p.preco_cents,
      moneda: (MONEDAS_DEL_VEHICULO as readonly string[]).includes(p.moeda) ? (p.moeda as MonedaDelVehiculo) : "ARS",
    });
  }
  return unidades;
}

export interface DecisionesTomadas {
  /** Mensajes ya aplicadas o ignoradas: salen de la lista. */
  decididas: Set<string>;
  /** Mensaje aplicada → unidad: una respuesta a ella habla de esa unidad. */
  aplicadas: Map<string, string>;
}

export async function leerDecisiones(db: SupabaseClient, orgId: string, ids: readonly string[]): Promise<DecisionesTomadas> {
  const decididas = new Set<string>();
  const aplicadas = new Map<string, string>();
  const unicos = [...new Set(ids)];
  // De a tandas: el filtro `in` viaja en la URL de PostgREST.
  for (let i = 0; i < unicos.length; i += 100) {
    const { data, error } = await db
      .from("autoventa_novedades_de_stock")
      .select("message_id, destino, product_id")
      .eq("organization_id", orgId)
      .in("message_id", unicos.slice(i, i + 100));
    if (error) throw new Error(`autoventa_novedades_de_stock: ${error.message}`);
    for (const d of (data ?? []) as { message_id: string; destino: string; product_id: string | null }[]) {
      decididas.add(d.message_id);
      if (d.destino === "aplicada" && d.product_id) aplicadas.set(d.message_id, d.product_id);
    }
  }
  return { decididas, aplicadas };
}

export interface ValoresDeLaUnidad {
  estado: EstadoDelVehiculo | null;
  precioCents: number;
  moneda: string;
}

export type ResultadoDeNovedad =
  | { ok: true; antes: ValoresDeLaUnidad | null; despues: ValoresDeLaUnidad | null }
  | {
      ok: false;
      motivo: "sin_grupo" | "fuera_del_grupo" | "ya_decidida" | "producto_ajeno" | "sin_ficha" | "sin_permiso";
      detalle?: string;
    };

/**
 * Aplica o ignora una novedad. La unidad cambia PRIMERO y la decisión se guarda
 * después: si la segunda escritura falla, la novedad sigue en la lista y
 * aplicarla otra vez deja la unidad igual (poner el mismo estado o el mismo
 * precio no cambia nada). Al revés, una decisión guardada sin el cambio sacaría
 * de la lista algo que nunca se aplicó.
 */
export async function decidirNovedad(
  db: SupabaseClient,
  orgId: string,
  userId: string | null,
  d: DecisionDeNovedad,
): Promise<ResultadoDeNovedad> {
  const grupo = await grupoElegido(db, orgId);
  if (!grupo?.conversationId) return { ok: false, motivo: "sin_grupo" };

  const { data: mensaje, error: errM } = await db
    .from("messages")
    .select("id")
    .eq("organization_id", orgId)
    .eq("conversation_id", grupo.conversationId)
    .eq("type", "text")
    .eq("id", d.mensaje_id)
    .maybeSingle();
  if (errM) throw new Error(`messages: ${errM.message}`);
  if (!mensaje) return { ok: false, motivo: "fuera_del_grupo" };

  const { data: previa, error: errPrev } = await db
    .from("autoventa_novedades_de_stock")
    .select("message_id")
    .eq("organization_id", orgId)
    .eq("message_id", d.mensaje_id)
    .maybeSingle();
  if (errPrev) throw new Error(`autoventa_novedades_de_stock: ${errPrev.message}`);
  if (previa) return { ok: false, motivo: "ya_decidida" };

  let antes: ValoresDeLaUnidad | null = null;
  let despues: ValoresDeLaUnidad | null = null;
  if (d.destino === "aplicada") {
    const { data: producto, error: errP } = await db
      .from("catalog_products")
      .select("id, preco_cents, moeda")
      .eq("organization_id", orgId)
      .eq("id", d.producto_id)
      .maybeSingle();
    if (errP) throw new Error(`catalog_products: ${errP.message}`);
    if (!producto) return { ok: false, motivo: "producto_ajeno" };
    const p = producto as { preco_cents: number; moeda: string };
    const ficha = (await fichasDosProdutos(db, orgId, [d.producto_id])).get(d.producto_id) ?? null;
    if (d.estado && !ficha) return { ok: false, motivo: "sin_ficha" };
    antes = { estado: ficha?.estado ?? null, precioCents: p.preco_cents, moneda: p.moeda };

    if (d.estado) {
      const { data: tocadas, error } = await db
        .from("catalog_vehicle_details")
        .update({ estado: d.estado })
        .eq("organization_id", orgId)
        .eq("product_id", d.producto_id)
        .select("product_id");
      if (error) {
        if (sinPermiso(error.message)) return { ok: false, motivo: "sin_permiso", detalle: error.message };
        throw new Error(`catalog_vehicle_details: ${error.message}`);
      }
      // La RLS filtra en silencio: cero filas es "no podés", no "listo".
      if ((tocadas ?? []).length === 0) return { ok: false, motivo: "sin_permiso" };
    }
    if (d.precio) {
      const { data: tocadas, error } = await db
        .from("catalog_products")
        .update({ preco_cents: d.precio.cents, moeda: d.precio.moneda })
        .eq("organization_id", orgId)
        .eq("id", d.producto_id)
        .select("id");
      if (error) {
        if (sinPermiso(error.message)) return { ok: false, motivo: "sin_permiso", detalle: error.message };
        throw new Error(`catalog_products: ${error.message}`);
      }
      if ((tocadas ?? []).length === 0) return { ok: false, motivo: "sin_permiso" };
    }
    despues = {
      estado: d.estado ?? antes.estado,
      precioCents: d.precio?.cents ?? antes.precioCents,
      moneda: d.precio?.moneda ?? antes.moneda,
    };
  }

  const aplicada = d.destino === "aplicada" ? d : null;
  const fila = {
    message_id: d.mensaje_id,
    organization_id: orgId,
    destino: d.destino,
    product_id: aplicada?.producto_id ?? null,
    estado_nuevo: aplicada?.estado ?? null,
    precio_cents: aplicada?.precio?.cents ?? null,
    moneda: aplicada?.precio?.moneda ?? null,
    decided_by_user_id: userId,
  };
  // Dos personas con la misma pantalla: la primera decisión vale.
  const { error: errI } = await db
    .from("autoventa_novedades_de_stock")
    .upsert(fila, { onConflict: "message_id", ignoreDuplicates: true });
  if (errI) {
    if (sinPermiso(errI.message)) return { ok: false, motivo: "sin_permiso", detalle: errI.message };
    throw new Error(`autoventa_novedades_de_stock: ${errI.message}`);
  }
  return { ok: true, antes, despues };
}
