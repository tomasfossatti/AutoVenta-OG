/**
 * Del stock a la imagen guardada (fork AutoVenta, F4): junta la unidad, la foto
 * de tapa, el logo y el color de la agencia, dibuja la pieza y la sube al bucket
 * privado. Los dos caminos que crean piezas (la unidad nueva y el botón de la
 * tarjeta) pasan por acá.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import { CONFIGURACAO_PADRAO, precoPublico, precoSemCentavosZerados } from "@/lib/autoventa/catalogo-web";
import type { MarcaDelSistema } from "@/lib/autoventa/ficha";
import { TAMANHO_MAXIMO_DO_LOGO } from "@/lib/branding/logo";
import { farejarTipo } from "@/lib/branding/logo-arquivo";
import { BUCKET_DAS_FOTOS, fotoPertenceAoProduto } from "@/lib/catalogo/fotos";
import { logger } from "@/lib/logger";

import { dibujarPieza, type DatosDePieza } from "./plantillas";
import type { FormatoDePieza, Pieza, UnidadHoy, Variante } from "./reglas";

export const BUCKET_DE_PIEZAS = "autoventa-piezas";
const COLOR_SIN_MARCA = "#1f2937";

export type UnidadParaPieza = UnidadHoy & {
  id: string;
  nombre: string;
  condicion: string | null;
  anio: number | null;
  combustible: string | null;
  transmision: string | null;
  color: string | null;
  foto: string | null;
};

export async function leerUnidad(admin: SupabaseClient, org: string, id: string): Promise<UnidadParaPieza | null> {
  const [producto, detalle] = await Promise.all([
    admin
      .from("catalog_products")
      .select("id, nome, preco_cents, moeda, fotos, ativo, controla_estoque, quantidade")
      .eq("organization_id", org)
      .eq("id", id)
      .maybeSingle(),
    admin
      .from("catalog_vehicle_details")
      .select("estado, condicion, anio, kilometros, combustible, transmision, color, tipo_de_precio")
      .eq("organization_id", org)
      .eq("product_id", id)
      .maybeSingle(),
  ]);
  if (producto.error || detalle.error) throw new Error("unidad_no_leida");
  const p = producto.data;
  const d = detalle.data;
  if (!p || !d) return null;
  // La columna la escribe la pantalla y acá se lee con permiso de servicio: solo fotos de este producto.
  const foto = ((p.fotos as string[] | null) ?? []).find((f) => fotoPertenceAoProduto(f, org, id)) ?? null;
  return {
    id,
    nombre: p.nome,
    precio_cents: Number(p.preco_cents),
    moneda: p.moeda,
    tipo_de_precio: d.tipo_de_precio,
    disponible: p.ativo && d.estado === "disponible" && (!p.controla_estoque || Number(p.quantidade) > 0),
    condicion: d.condicion,
    anio: d.anio,
    kilometros: d.kilometros,
    combustible: d.combustible,
    transmision: d.transmision,
    color: d.color,
    foto,
  };
}

/** La agencia decide si el precio se muestra en un solo lugar: el catálogo web. */
export async function muestraPrecio(admin: SupabaseClient, org: string): Promise<boolean> {
  const { data, error } = await admin
    .from("autoventa_catalogo_web")
    .select("mostrar_precio")
    .eq("organization_id", org)
    .maybeSingle();
  if (error) throw new Error("mostrar_precio_no_leido");
  return (data as { mostrar_precio: boolean } | null)?.mostrar_precio ?? CONFIGURACAO_PADRAO.mostrar_precio;
}

/** El monto como va en el texto: la entrega se nombra siempre, para que no se lea como el precio total. */
export function precioEscrito(u: Pick<UnidadHoy, "moneda" | "tipo_de_precio">, cents: number): string {
  const monto = precoSemCentavosZerados(cents, u.moneda);
  return u.tipo_de_precio === "entrega" ? `Entrega ${monto}` : monto;
}

/** Fuera de estos caracteres la letra embebida no tiene dibujo, y `next/og` saldría a buscarla a internet. */
const escribible = (s: string) => s.replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, "").replace(/\s+/g, " ").trim();
/** El stock guarda claves sin tilde; en la imagen van como se escriben. */
const ROTULOS: Record<string, string> = {
  nafta: "Nafta",
  diesel: "Diésel",
  gnc: "GNC",
  hibrido: "Híbrido",
  electrico: "Eléctrico",
  manual: "Manual",
  automatica: "Automática",
};

export function datosDe(u: UnidadParaPieza): { nombre: string; datos: string[] } {
  const nombre = escribible(u.nombre) || "Unidad disponible";
  const datos = [
    u.anio && !nombre.includes(String(u.anio)) ? String(u.anio) : null,
    u.condicion === "0km" ? "0 km" : u.kilometros !== null ? `${u.kilometros.toLocaleString("es-AR")} km` : null,
    u.combustible ? (ROTULOS[u.combustible] ?? null) : null,
    u.transmision ? (ROTULOS[u.transmision] ?? null) : null,
  ].filter((x): x is string => !!x);
  return { nombre: nombre.slice(0, 90), datos };
}

async function leerLogo(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const r = await fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(4000) });
    const bytes = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    const tipo = bytes && bytes.length <= TAMANHO_MAXIMO_DO_LOGO ? farejarTipo(bytes) : null;
    return tipo ? `data:${tipo};base64,${bytes!.toString("base64")}` : null;
  } catch {
    // Sin el logo la pieza lleva el nombre de la agencia: mejor eso que no tenerla.
    logger.warn("[autoventa/piezas] logo no disponible");
    return null;
  }
}

export type Material = { base: Omit<DatosDePieza, "precio" | "precioRotulo">; precio: string | null; precioRotulo: string | null; pieza: Omit<Pieza, "variante"> };

/** Todo lo que se lee una sola vez aunque después se dibujen el post y la historia. */
export async function reunirMaterial(
  admin: SupabaseClient,
  org: string,
  unidad: UnidadParaPieza,
  marca: MarcaDelSistema,
): Promise<Material | null> {
  if (!unidad.foto) return null;
  const [foto, agencia, conPrecio, logo] = await Promise.all([
    admin.storage.from(BUCKET_DAS_FOTOS).download(unidad.foto),
    admin.from("organizations").select("display_name").eq("id", org).maybeSingle(),
    muestraPrecio(admin, org),
    leerLogo(marca.logoUrl),
  ]);
  if (foto.error || !foto.data) throw new Error("foto_no_leida");
  const precio = precoPublico(unidad.precio_cents, conPrecio);
  return {
    base: {
      ...datosDe(unidad),
      foto: Buffer.from(await foto.data.arrayBuffer()),
      logo,
      agencia: escribible((agencia.data as { display_name: string } | null)?.display_name ?? "").slice(0, 40),
      color: marca.colorPrincipal ?? COLOR_SIN_MARCA,
    },
    precio: precio === null ? null : escribible(precoSemCentavosZerados(precio, unidad.moneda)),
    precioRotulo: precio !== null && unidad.tipo_de_precio === "entrega" ? "Entrega" : null,
    pieza: { precio_cents: precio, moneda: unidad.moneda, kilometros: unidad.kilometros, tipo_de_precio: unidad.tipo_de_precio },
  };
}

export async function guardarPieza(
  admin: SupabaseClient,
  e: { org: string; publicacionId: string; formato: FormatoDePieza; variante: Variante; material: Material },
): Promise<{ archivo: string; pieza: Pieza }> {
  const imagen = await dibujarPieza(e.formato, e.variante, { ...e.material.base, precio: e.material.precio, precioRotulo: e.material.precioRotulo });
  const archivo = `${e.org}/${e.publicacionId}/${randomUUID()}.jpg`;
  const { error } = await admin.storage.from(BUCKET_DE_PIEZAS).upload(archivo, imagen, { contentType: "image/jpeg" });
  if (error) throw new Error(`pieza_no_guardada: ${error.message}`);
  return { archivo, pieza: { variante: e.variante, ...e.material.pieza } };
}

export async function borrarPiezas(admin: SupabaseClient, archivos: string[]): Promise<void> {
  if (archivos.length === 0) return;
  const { error } = await admin.storage.from(BUCKET_DE_PIEZAS).remove(archivos);
  if (error) logger.warn("[autoventa/piezas] archivo viejo no borrado", { error: error.message });
}
