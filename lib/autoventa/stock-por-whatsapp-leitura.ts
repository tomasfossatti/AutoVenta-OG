/**
 * FORK AUTOVENTA — etapa 3 del stock por fotos: lo que va al banco.
 *
 * Lee el grupo elegido, los grupos ligados para elegir, las mensajes del grupo
 * agrupadas en lotes (`agruparEnLotes`) y las fotos ya aprovechadas; guarda la
 * elección del grupo y la marca de un lote cargado o descartado; entrega los
 * bytes de una foto del grupo para que la tarjeta de la etapa 2 la lea.
 *
 * `db` es el cliente de la SESIÓN (RLS de la 9911 y de `messages` decide). Solo
 * la descarga del Storage usa service role, y recién después de confirmar por la
 * sesión que la foto es del grupo del stock de esta organización.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { isMediaPathInOrganization } from "@/lib/messaging/media/upload-validation";
import { createAdminClient } from "@/lib/supabase/admin";

import { grupoElegido, sinPermiso } from "./grupo-del-stock";
import { NOVEDADES_EN_PANTALLA, novedadesPendientes, type NovedadPendiente, type UnidadDelStock } from "./novedades-de-stock";
import { leerDecisiones, leerUnidades } from "./novedades-de-stock-leitura";

import {
  type Remitente,
  agruparEnLotes,
  DIAS_HACIA_ATRAS,
  LOTES_EN_PANTALLA,
  lotesPendientes,
  MENSAJES_POR_LECTURA,
  remitenteDeLaMensaje,
  type Lote,
  type MarcaDeLote,
  type MensajeDelGrupo,
} from "./stock-por-whatsapp";

export interface GrupoParaElegir {
  id: string;
  nombre: string | null;
}

export interface EstadoDelStockPorWhatsapp {
  /** El grupo elegido; `activo` falso = la conexión lo desvinculó y no entra nada nuevo. */
  grupo: (GrupoParaElegir & { activo: boolean }) | null;
  /** Grupos ligados en Conexiones › Grupos, para elegir. */
  grupos: GrupoParaElegir[];
  lotes: Lote[];
  /** Lotes pendientes que no entraron en la pantalla. */
  lotesFuera: number;
  /** Etapa 4: lo que el grupo dijo de unidades ya cargadas y nadie decidió. */
  novedades: NovedadPendiente<Remitente>[];
  novedadesFuera: number;
  /** Las unidades que una novedad puede tocar (para elegir en la pantalla). */
  unidades: UnidadDelStock[];
}

export async function leerEstadoDelStock(db: SupabaseClient, orgId: string, ahora = new Date()): Promise<EstadoDelStockPorWhatsapp> {
  const [grupo, ligados] = await Promise.all([
    grupoElegido(db, orgId),
    db
      .from("channel_session_groups")
      .select("id, subject")
      .eq("organization_id", orgId)
      .eq("enabled", true)
      .order("subject", { ascending: true }),
  ]);
  if (ligados.error) throw new Error(`channel_session_groups: ${ligados.error.message}`);
  const grupos = ((ligados.data ?? []) as { id: string; subject: string | null }[]).map((g) => ({ id: g.id, nombre: g.subject }));

  const base = { grupos, grupo: grupo ? { id: grupo.id, nombre: grupo.nombre, activo: grupo.activo } : null };
  if (!grupo?.conversationId) return { ...base, lotes: [], lotesFuera: 0, novedades: [], novedadesFuera: 0, unidades: [] };

  const desde = new Date(ahora.getTime() - DIAS_HACIA_ATRAS * 24 * 60 * 60 * 1000).toISOString();
  const { data: filas, error } = await db
    .from("messages")
    .select("id, type, body, sent_at, direction, metadata, media_storage_path, reply_to_message_id")
    .eq("organization_id", orgId)
    .eq("conversation_id", grupo.conversationId)
    .in("type", ["image", "text"])
    .is("revoked_at", null)
    .gte("sent_at", desde)
    .order("sent_at", { ascending: false })
    .limit(MENSAJES_POR_LECTURA);
  if (error) throw new Error(`messages: ${error.message}`);

  const mensajes: MensajeDelGrupo[] = (
    (filas ?? []) as {
      id: string;
      type: string;
      body: string | null;
      sent_at: string;
      direction: string;
      metadata: unknown;
      media_storage_path: string | null;
      reply_to_message_id: string | null;
    }[]
  ).map((f) => ({
    id: f.id,
    tipo: f.type === "image" ? "image" : "text",
    texto: f.body,
    enviadoEn: f.sent_at,
    remitente: remitenteDeLaMensaje(f.direction, f.metadata),
    guardada: Boolean(f.media_storage_path),
    respondeA: f.reply_to_message_id ?? null,
  }));

  const lotes = agruparEnLotes(mensajes);
  // Una respuesta puede apuntar a una foto o a una novedad más vieja que la
  // ventana de 30 días: sus ids entran en las dos consultas de marcas.
  const respondidas = mensajes.flatMap((m) => (m.respondeA ? [m.respondeA] : []));
  const fotos = [...new Set([...lotes.flatMap((l) => l.fotos), ...respondidas])];
  const usadas = new Set<string>();
  const fotosCargadas = new Map<string, string>();
  // De a tandas: el filtro `in` viaja en la URL de PostgREST.
  for (let i = 0; i < fotos.length; i += 100) {
    const { data, error: errU } = await db
      .from("autoventa_fotos_de_stock_usadas")
      .select("message_id, destino, product_id")
      .eq("organization_id", orgId)
      .in("message_id", fotos.slice(i, i + 100));
    if (errU) throw new Error(`autoventa_fotos_de_stock_usadas: ${errU.message}`);
    for (const u of (data ?? []) as { message_id: string; destino?: string; product_id?: string | null }[]) {
      usadas.add(u.message_id);
      if (u.destino === "cargada" && u.product_id) fotosCargadas.set(u.message_id, u.product_id);
    }
  }
  const pendientes = lotesPendientes(lotes, usadas);

  const textos = mensajes.filter((m) => m.tipo === "text").map((m) => m.id);
  const [decisiones, unidades] = await Promise.all([leerDecisiones(db, orgId, [...textos, ...respondidas]), leerUnidades(db, orgId)]);
  const novedades = novedadesPendientes(mensajes, {
    lotes,
    fotosCargadas,
    novedadesAplicadas: decisiones.aplicadas,
    decididas: decisiones.decididas,
    unidades,
  });
  return {
    ...base,
    lotes: pendientes.slice(0, LOTES_EN_PANTALLA),
    lotesFuera: Math.max(0, pendientes.length - LOTES_EN_PANTALLA),
    novedades: novedades.slice(0, NOVEDADES_EN_PANTALLA),
    novedadesFuera: Math.max(0, novedades.length - NOVEDADES_EN_PANTALLA),
    unidades,
  };
}

export type ResultadoDeEscritura =
  | { ok: true }
  | { ok: false; motivo: "grupo_ajeno" | "fuera_del_grupo" | "producto_ajeno" | "sin_grupo" | "sin_permiso"; detalle?: string };

export async function elegirGrupoDelStock(
  db: SupabaseClient,
  orgId: string,
  userId: string | null,
  grupoId: string | null,
): Promise<ResultadoDeEscritura> {
  if (grupoId) {
    const { data, error } = await db
      .from("channel_session_groups")
      .select("id")
      .eq("organization_id", orgId)
      .eq("id", grupoId)
      .eq("enabled", true)
      .maybeSingle();
    if (error) throw new Error(`channel_session_groups: ${error.message}`);
    if (!data) return { ok: false, motivo: "grupo_ajeno" };
  }
  const { error } = await db
    .from("autoventa_grupo_de_stock")
    .upsert(
      { organization_id: orgId, channel_session_group_id: grupoId, updated_by_user_id: userId },
      { onConflict: "organization_id" },
    );
  if (error) {
    if (sinPermiso(error.message)) return { ok: false, motivo: "sin_permiso", detalle: error.message };
    throw new Error(`autoventa_grupo_de_stock: ${error.message}`);
  }
  return { ok: true };
}

/**
 * Marca las fotos de un lote. Todas tienen que ser fotos de la conversación del
 * grupo del stock de ESTA organización: la marca esconde el lote de la tela, y
 * una marca sobre mensajes de otra conversación escondería algo que no es stock.
 */
export async function marcarLote(
  db: SupabaseClient,
  orgId: string,
  userId: string | null,
  marca: MarcaDeLote,
): Promise<ResultadoDeEscritura> {
  const grupo = await grupoElegido(db, orgId);
  if (!grupo?.conversationId) return { ok: false, motivo: "sin_grupo" };
  const ids = [...new Set(marca.mensajes)];

  const { data: fotos, error } = await db
    .from("messages")
    .select("id")
    .eq("organization_id", orgId)
    .eq("conversation_id", grupo.conversationId)
    .eq("type", "image")
    .in("id", ids);
  if (error) throw new Error(`messages: ${error.message}`);
  if ((fotos ?? []).length !== ids.length) return { ok: false, motivo: "fuera_del_grupo" };

  if (marca.destino === "cargada") {
    const { data: producto, error: errP } = await db
      .from("catalog_products")
      .select("id")
      .eq("organization_id", orgId)
      .eq("id", marca.producto_id)
      .maybeSingle();
    if (errP) throw new Error(`catalog_products: ${errP.message}`);
    if (!producto) return { ok: false, motivo: "producto_ajeno" };
  }

  const filas = ids.map((id) => ({
    message_id: id,
    organization_id: orgId,
    destino: marca.destino,
    product_id: marca.destino === "cargada" ? marca.producto_id : null,
    decided_by_user_id: userId,
  }));
  // Doble clic, o dos personas con la misma tela abierta: la primera marca vale
  // y la segunda no cambia nada.
  const { error: errI } = await db
    .from("autoventa_fotos_de_stock_usadas")
    .upsert(filas, { onConflict: "message_id", ignoreDuplicates: true });
  if (errI) {
    if (sinPermiso(errI.message)) return { ok: false, motivo: "sin_permiso", detalle: errI.message };
    throw new Error(`autoventa_fotos_de_stock_usadas: ${errI.message}`);
  }
  return { ok: true };
}

export type FotoDelGrupo =
  | { ok: true; bytes: Uint8Array; mime: string }
  | { ok: false; motivo: "no_encontrada" | "sin_guardar" };

/** Los bytes de una foto del grupo del stock, para que la tarjeta la lea y la suba a la unidad. */
export async function fotoDelGrupo(db: SupabaseClient, orgId: string, messageId: string): Promise<FotoDelGrupo> {
  const grupo = await grupoElegido(db, orgId);
  if (!grupo?.conversationId) return { ok: false, motivo: "no_encontrada" };
  const { data, error } = await db
    .from("messages")
    .select("id, media_storage_path, media_mime")
    .eq("organization_id", orgId)
    .eq("conversation_id", grupo.conversationId)
    .eq("type", "image")
    .eq("id", messageId)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) throw new Error(`messages: ${error.message}`);
  if (!data) return { ok: false, motivo: "no_encontrada" };
  const fila = data as { media_storage_path: string | null; media_mime: string | null };
  if (!fila.media_storage_path) return { ok: false, motivo: "sin_guardar" };
  if (!isMediaPathInOrganization(fila.media_storage_path, orgId)) return { ok: false, motivo: "no_encontrada" };

  const { data: blob, error: errD } = await createAdminClient().storage.from("whatsapp-media").download(fila.media_storage_path);
  if (errD || !blob) return { ok: false, motivo: "sin_guardar" };
  return { ok: true, bytes: new Uint8Array(await blob.arrayBuffer()), mime: fila.media_mime ?? blob.type ?? "application/octet-stream" };
}
