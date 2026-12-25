/**
 * La cola del Marketplace contra la base y el Storage (fork AutoVenta, 9918).
 *
 * Se lee con la sesión de la persona, así la RLS vuelve a cobrar la agencia, y
 * toda consulta filtra `organization_id` igual. Solo se escribe con el cliente de
 * servicio: la tabla no acepta escritura de la sesión, y completar un dato vacío
 * de la ficha es algo que el vendedor puede hacer acá y no en el stock.
 *
 * Una lectura que falla lanza: una cola vacía diría que no hay nada para publicar
 * ni para dar de baja.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { strToU8, zipSync } from "fflate";

import { normalizarWhatsapp } from "@/lib/autoventa/catalogo-web";
import { agenciaDaFicha, lerConfiguracao, TETO_DE_UNIDADES } from "@/lib/autoventa/catalogo-web-leitura";
import type { ColoresDeMarca } from "@/lib/autoventa/colores-del-logo";
import { leerFicha } from "@/lib/autoventa/ficha";
import { TAMANHO_MAXIMO_DO_LOGO } from "@/lib/branding/logo";
import { BUCKET_DAS_FOTOS, fotoPertenceAoProduto, mimeDaFoto } from "@/lib/catalogo/fotos";
import { fichasDosProdutos, type EstadoDelVehiculo, type FichaGuardada } from "@/lib/catalogo/vehiculo";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

import { armarPaquete, faltantesDe, nombreDelAuto, nombreDeArchivo, textoDeLaDescarga, tituloDe, type DatosDeLaAgencia, type Paquete, type UnidadDelStock } from "./paquete";
import { dibujarPortada } from "./portada";
import { grupoDe, type Cambio, type Encuadre, type EstadoEnMarketplace, type Grupo, type Luz, sePuedeRegistrar } from "./reglas";

const VALIDEZ_DE_LAS_FOTOS_S = 3600;
const TABLA = "autoventa_marketplace";
const COLUMNAS_DEL_PRODUCTO = "id, nome, descricao, marca, preco_cents, moeda, fotos, ativo, created_at";
const COLUMNAS_DEL_REGISTRO =
  "id, product_id, unidad, estado, descripcion, portada_foto, portada_encuadre, portada_luz, perfil, link, motivo, publicada_en, updated_at";

export interface Registro {
  id: string;
  product_id: string | null;
  unidad: string;
  estado: EstadoEnMarketplace;
  descripcion: string | null;
  portada_foto: string | null;
  portada_encuadre: Encuadre;
  portada_luz: Luz;
  perfil: string | null;
  link: string | null;
  motivo: string | null;
  publicada_en: string | null;
  updated_at: string;
}

interface Producto {
  id: string;
  nome: string;
  descricao: string | null;
  marca: string | null;
  preco_cents: number;
  moeda: string;
  fotos: string[] | null;
  ativo: boolean;
  created_at: string;
}

// ─── La agencia ──────────────────────────────────────────────────────────────

interface Agencia extends DatosDeLaAgencia {
  logoUrl: string | null;
  colores: ColoresDeMarca;
}

async function leerAgencia(db: SupabaseClient, organizationId: string): Promise<Agencia> {
  const [leida, web] = await Promise.all([leerFicha(db, organizationId), lerConfiguracao(db, organizationId)]);
  const { logoUrl, colores } = agenciaDaFicha(leida);
  // Con la ficha ilegible faltan ubicación y WhatsApp: la pantalla los pide y no se publica a medias.
  if (!leida.ok) return { ubicacion: null, whatsapp: null, logoUrl, colores };
  const { negocio, canales } = leida.ficha;
  return {
    ubicacion: negocio.direccion ?? negocio.zona_de_venta?.[0] ?? null,
    whatsapp: normalizarWhatsapp(canales.whatsapp_ventas) ?? web.whatsapp,
    logoUrl,
    colores,
  };
}

// ─── El stock ────────────────────────────────────────────────────────────────

const aUnidad = (organizationId: string, p: Producto, ficha: FichaGuardada): UnidadDelStock => ({
  id: p.id,
  nombre: p.nome,
  descripcion: p.descricao,
  marca: p.marca,
  precio_cents: p.preco_cents,
  moneda: p.moeda,
  // La firma y la descarga van con el cliente de servicio: solo fotos de esta unidad.
  fotos: (p.fotos ?? []).filter((c) => fotoPertenceAoProduto(c, organizationId, p.id)),
  ficha,
});

const estaDisponible = (p: Producto | undefined, f: FichaGuardada | undefined) =>
  Boolean(p?.ativo && f?.estado === "disponible");

async function leerProductos(db: SupabaseClient, organizationId: string, ids: string[]): Promise<Map<string, Producto>> {
  const productos = new Map<string, Producto>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from("catalog_products")
      .select(COLUMNAS_DEL_PRODUCTO)
      .eq("organization_id", organizationId)
      .in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`marketplace_leer_stock: ${error.message}`);
    for (const p of (data ?? []) as unknown as Producto[]) productos.set(p.id, p);
  }
  return productos;
}

async function firmar(caminos: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (caminos.length === 0) return urls;
  const { data } = await createAdminClient().storage.from(BUCKET_DAS_FOTOS).createSignedUrls(caminos, VALIDEZ_DE_LAS_FOTOS_S);
  for (const f of data ?? []) if (f.path && f.signedUrl) urls.set(f.path, f.signedUrl);
  return urls;
}

// ─── La cola ─────────────────────────────────────────────────────────────────

export interface ItemDeLaCola {
  /** El registro, si ya se tocó la unidad. */
  registro_id: string | null;
  /** `null` cuando la unidad se borró del stock. */
  product_id: string | null;
  titulo: string;
  grupo: Grupo;
  estado: EstadoEnMarketplace;
  /** Por qué hay que darla de baja: su estado en el stock, u "oculta" o "borrada". */
  en_stock: EstadoDelVehiculo | "oculta" | "borrada";
  faltan: number;
  foto: string | null;
  perfil: string | null;
  link: string | null;
  publicada_en: string | null;
  updated_at: string | null;
}

export async function leerCola(db: SupabaseClient, organizationId: string): Promise<ItemDeLaCola[]> {
  const [registrosLeidos, disponibles, agencia] = await Promise.all([
    db.from(TABLA).select(COLUMNAS_DEL_REGISTRO).eq("organization_id", organizationId).neq("estado", "dada_de_baja").limit(1000),
    db
      .from("catalog_vehicle_details")
      .select("product_id")
      .eq("organization_id", organizationId)
      .eq("estado", "disponible")
      .limit(TETO_DE_UNIDADES),
    leerAgencia(db, organizationId),
  ]);
  if (registrosLeidos.error) throw new Error(`marketplace_leer_cola: ${registrosLeidos.error.message}`);
  if (disponibles.error) throw new Error(`marketplace_leer_stock: ${disponibles.error.message}`);

  const registros = (registrosLeidos.data ?? []) as unknown as Registro[];
  const deLaUnidad = new Map(registros.filter((r) => r.product_id).map((r) => [r.product_id!, r]));
  const ids = [...new Set([...deLaUnidad.keys(), ...(disponibles.data ?? []).map((f) => f.product_id as string)])];
  const [productos, fichas] = await Promise.all([
    leerProductos(db, organizationId, ids),
    fichasDosProdutos(db, organizationId, ids),
  ]);

  const items: (ItemDeLaCola & { portada: string | null; creada: string })[] = [];
  const sumar = (registro: Registro | undefined, producto: Producto | undefined, ficha: FichaGuardada | undefined) => {
    const disponible = estaDisponible(producto, ficha);
    const grupo = grupoDe(registro?.estado ?? null, disponible);
    if (!grupo) return;
    const unidad = producto && ficha ? aUnidad(organizationId, producto, ficha) : null;
    items.push({
      registro_id: registro?.id ?? null,
      product_id: producto?.id ?? null,
      titulo: unidad ? tituloDe(unidad) : (producto?.nome ?? registro?.unidad ?? ""),
      grupo,
      estado: registro?.estado ?? "pendiente",
      en_stock: !producto || !ficha ? "borrada" : producto.ativo ? ficha.estado : "oculta",
      faltan: unidad ? faltantesDe(unidad, agencia).obligatorios.length : 0,
      foto: null,
      perfil: registro?.perfil ?? null,
      link: registro?.link ?? null,
      publicada_en: registro?.publicada_en ?? null,
      updated_at: registro?.updated_at ?? null,
      portada: unidad?.fotos[0] ?? null,
      creada: producto?.created_at ?? "",
    });
  };
  for (const id of ids) sumar(deLaUnidad.get(id), productos.get(id), fichas.get(id));
  for (const r of registros) if (!r.product_id) sumar(r, undefined, undefined);

  const urls = await firmar(items.map((i) => i.portada).filter((c): c is string => c !== null));
  return items
    .sort((a, b) => b.creada.localeCompare(a.creada) || a.titulo.localeCompare(b.titulo, "es"))
    .map(({ portada, creada: _creada, ...item }) => ({ ...item, foto: portada ? (urls.get(portada) ?? null) : null }));
}

// ─── Una unidad ──────────────────────────────────────────────────────────────

interface UnidadLeida {
  unidad: UnidadDelStock;
  agencia: Agencia;
  registro: Registro | null;
  disponible: boolean;
  paquete: Paquete;
}

/** `null` si no existe, no es de la agencia o no tiene ficha de vehículo. */
export async function leerUnidad(db: SupabaseClient, organizationId: string, productId: string): Promise<UnidadLeida | null> {
  const [productos, fichas, agencia, registroLeido] = await Promise.all([
    leerProductos(db, organizationId, [productId]),
    fichasDosProdutos(db, organizationId, [productId]),
    leerAgencia(db, organizationId),
    db
      .from(TABLA)
      .select(COLUMNAS_DEL_REGISTRO)
      .eq("organization_id", organizationId)
      .eq("product_id", productId)
      .neq("estado", "dada_de_baja")
      .maybeSingle(),
  ]);
  if (registroLeido.error) throw new Error(`marketplace_leer_unidad: ${registroLeido.error.message}`);
  const producto = productos.get(productId);
  const ficha = fichas.get(productId);
  if (!producto || !ficha) return null;
  const registro = registroLeido.data as unknown as Registro | null;
  const unidad = aUnidad(organizationId, producto, ficha);
  return {
    unidad,
    agencia,
    registro,
    disponible: estaDisponible(producto, ficha),
    paquete: armarPaquete(unidad, agencia, registro?.descripcion ?? null),
  };
}

export interface DetalleDeUnidad {
  product_id: string;
  disponible: boolean;
  estado: EstadoEnMarketplace;
  registro_id: string | null;
  updated_at: string | null;
  perfil: string | null;
  link: string | null;
  motivo: string | null;
  publicada_en: string | null;
  descripcion_editada: boolean;
  portada: { foto: string | null; encuadre: Encuadre; luz: Luz };
  fotos: { camino: string; url: string | null }[];
  paquete: Paquete;
}

/** La foto elegida para la portada; si ya no está en la unidad, la primera. */
const fotoDeLaPortada = (l: UnidadLeida) =>
  l.unidad.fotos.find((f) => f === l.registro?.portada_foto) ?? l.unidad.fotos[0] ?? null;

export async function detalleDe(l: UnidadLeida): Promise<DetalleDeUnidad> {
  const urls = await firmar(l.unidad.fotos);
  const r = l.registro;
  return {
    product_id: l.unidad.id,
    disponible: l.disponible,
    estado: r?.estado ?? "pendiente",
    registro_id: r?.id ?? null,
    updated_at: r?.updated_at ?? null,
    perfil: r?.perfil ?? null,
    link: r?.link ?? null,
    motivo: r?.motivo ?? null,
    publicada_en: r?.publicada_en ?? null,
    descripcion_editada: r?.descripcion != null,
    portada: { foto: fotoDeLaPortada(l), encuadre: r?.portada_encuadre ?? "centro", luz: r?.portada_luz ?? "suave" },
    fotos: l.unidad.fotos.map((camino) => ({ camino, url: urls.get(camino) ?? null })),
    paquete: l.paquete,
  };
}

// ─── La portada y la descarga ────────────────────────────────────────────────

async function bajarFoto(camino: string): Promise<Uint8Array | null> {
  const { data, error } = await createAdminClient().storage.from(BUCKET_DAS_FOTOS).download(camino);
  if (error || !data) {
    logger.warn("[autoventa/marketplace] no se pudo bajar una foto", { detalle: error?.message });
    return null;
  }
  return new Uint8Array(await data.arrayBuffer());
}

/** El logo sale de la marca de la agencia. Si no se puede leer, la portada va sin logo. */
async function bajarLogo(url: string | null): Promise<Uint8Array | null> {
  if (!url) return null;
  try {
    const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(3000), cache: "no-store" });
    if (!r.ok || Number(r.headers.get("content-length") ?? 0) > TAMANHO_MAXIMO_DO_LOGO) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    return bytes.byteLength <= TAMANHO_MAXIMO_DO_LOGO ? bytes : null;
  } catch {
    logger.warn("[autoventa/marketplace] no se pudo bajar el logo; la portada sale sin él");
    return null;
  }
}

/** `null` si la unidad no tiene fotos o la elegida no se puede leer. */
export async function portadaDe(l: UnidadLeida): Promise<Uint8Array<ArrayBuffer> | null> {
  const camino = fotoDeLaPortada(l);
  if (!camino) return null;
  const [foto, logo] = await Promise.all([bajarFoto(camino), bajarLogo(l.agencia.logoUrl)]);
  if (!foto) return null;
  const { anio } = l.unidad.ficha;
  return dibujarPortada({
    foto,
    logo,
    colores: l.agencia.colores,
    titulo: nombreDelAuto(l.unidad),
    anio: anio === null ? null : String(anio),
    precio: l.paquete.precio,
    esEntrega: l.paquete.tipo_de_precio === "entrega",
    encuadre: l.registro?.portada_encuadre ?? "centro",
    luz: l.registro?.portada_luz ?? "suave",
  });
}

/** Junta el ZIP. Las imágenes ya vienen comprimidas, así que se guardan tal cual. */
export function armarZip(portada: Uint8Array, fotos: { camino: string; bytes: Uint8Array }[], datos: string): Uint8Array<ArrayBuffer> {
  const archivos: Record<string, Uint8Array> = { "01-portada.png": portada };
  fotos.forEach((f, i) => {
    archivos[`${String(i + 2).padStart(2, "0")}-foto.${mimeDaFoto(f.camino) === "image/png" ? "png" : "jpg"}`] = f.bytes;
  });
  // La marca de UTF-8 es para que el Bloc de notas de Windows no rompa los acentos.
  archivos["datos.txt"] = strToU8(`\ufeff${datos.replace(/\n/g, "\r\n")}`);
  return new Uint8Array(zipSync(archivos, { level: 0 }));
}

/** La portada, las fotos originales en orden y el texto. `null` si alguna foto no se pudo bajar. */
export async function descargaDe(l: UnidadLeida): Promise<{ nombre: string; zip: Uint8Array<ArrayBuffer> } | null> {
  const [portada, ...bytes] = await Promise.all([portadaDe(l), ...l.unidad.fotos.map(bajarFoto)]);
  if (!portada || bytes.some((b) => b === null)) return null;
  const fotos = l.unidad.fotos.map((camino, i) => ({ camino, bytes: bytes[i]! }));
  return { nombre: `${nombreDeArchivo(l.paquete.titulo)}.zip`, zip: armarZip(portada, fotos, textoDeLaDescarga(l.paquete)) };
}

// ─── Los cambios ─────────────────────────────────────────────────────────────

export type ResultadoDelCambio =
  | { ok: true; registroId: string | null; anterior: EstadoEnMarketplace }
  | { ok: false; motivo: "cambio_en_el_medio" | "foto_ajena" | "no_se_puede_registrar" | "nada_para_completar" | "error" };

/**
 * Graba el registro de la unidad. Sin fila todavía, la crea; el índice único de
 * la base es el que impide dos publicaciones vivas de la misma unidad.
 */
async function grabar(
  organizationId: string,
  l: UnidadLeida,
  versionVista: string | null,
  cambios: Record<string, unknown>,
): Promise<ResultadoDelCambio> {
  const anterior = l.registro?.estado ?? "pendiente";
  const admin = createAdminClient();
  const consulta = versionVista
    ? admin
        .from(TABLA)
        .update(cambios)
        .eq("organization_id", organizationId)
        .eq("product_id", l.unidad.id)
        .eq("updated_at", versionVista)
        .neq("estado", "dada_de_baja")
    : admin.from(TABLA).insert({ organization_id: organizationId, product_id: l.unidad.id, ...cambios });
  const { data, error } = await consulta.select("id").maybeSingle();
  if (error?.code === "23505") return { ok: false, motivo: "cambio_en_el_medio" };
  if (error) {
    logger.error("[autoventa/marketplace] no se pudo guardar", { organizationId, code: error.code });
    return { ok: false, motivo: "error" };
  }
  return data ? { ok: true, registroId: data.id as string, anterior } : { ok: false, motivo: "cambio_en_el_medio" };
}

export async function aplicarCambio(
  organizationId: string,
  l: UnidadLeida,
  cambio: Cambio,
  userId: string,
): Promise<ResultadoDelCambio> {
  const unidad = l.paquete.titulo.slice(0, 300);

  if (cambio.accion === "completar") {
    // Solo los que hoy están vacíos: cambiar un dato cargado es del gerente, en el stock.
    const { accion: _accion, ...datos } = cambio;
    const campos = Object.keys(datos).filter((k) => datos[k as keyof typeof datos] !== undefined);
    if (campos.length === 0) return { ok: false, motivo: "nada_para_completar" };
    let consulta = createAdminClient()
      .from("catalog_vehicle_details")
      .update(datos)
      .eq("organization_id", organizationId)
      .eq("product_id", l.unidad.id);
    for (const campo of campos) consulta = consulta.is(campo, null);
    const { data, error } = await consulta.select("product_id").maybeSingle();
    if (error) {
      logger.error("[autoventa/marketplace] no se pudo completar la ficha", { organizationId, code: error.code });
      return { ok: false, motivo: "error" };
    }
    if (!data) return { ok: false, motivo: "cambio_en_el_medio" };
    return { ok: true, registroId: l.registro?.id ?? null, anterior: l.registro?.estado ?? "pendiente" };
  }

  if (cambio.accion === "preparar") {
    const { portada, descripcion } = cambio;
    if (portada?.foto && !l.unidad.fotos.includes(portada.foto)) return { ok: false, motivo: "foto_ajena" };
    return grabar(organizationId, l, cambio.updated_at, {
      unidad,
      // El texto automático no se guarda: así sigue a la ficha.
      ...(descripcion === undefined
        ? {}
        : { descripcion: descripcion === l.paquete.descripcion_automatica ? null : descripcion }),
      ...(portada
        ? { portada_foto: portada.foto, portada_encuadre: portada.encuadre, portada_luz: portada.luz }
        : {}),
    });
  }

  const estado = l.registro?.estado ?? null;
  const faltanObligatorios = l.paquete.faltan.obligatorios.length > 0;
  if (!sePuedeRegistrar(estado, { disponible: l.disponible, faltanObligatorios })) {
    return { ok: false, motivo: "no_se_puede_registrar" };
  }
  const estabaEnFacebook = estado === "en_revision" || estado === "publicada";
  return grabar(organizationId, l, cambio.updated_at, {
    unidad,
    estado: cambio.estado,
    perfil: cambio.perfil,
    link: cambio.link ?? null,
    motivo: cambio.motivo ?? null,
    // La fecha es la de la primera vez que se registró en Facebook, no la de cada retoque.
    ...(estabaEnFacebook ? {} : { publicada_en: new Date().toISOString(), publicada_por: userId }),
  });
}

/** Por id de registro: la unidad puede haberse borrado del stock. */
export async function darDeBaja(
  organizationId: string,
  id: string,
  versionVista: string,
): Promise<{ ok: true; product_id: string | null } | { ok: false; motivo: "cambio_en_el_medio" | "error" }> {
  const { data, error } = await createAdminClient()
    .from(TABLA)
    .update({ estado: "dada_de_baja", baja_en: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("id", id)
    .eq("updated_at", versionVista)
    .in("estado", ["en_revision", "publicada"])
    .select("product_id")
    .maybeSingle();
  if (error) {
    logger.error("[autoventa/marketplace] no se pudo dar de baja", { organizationId, code: error.code });
    return { ok: false, motivo: "error" };
  }
  return data ? { ok: true, product_id: data.product_id as string | null } : { ok: false, motivo: "cambio_en_el_medio" };
}
