/**
 * De "aprobada" a Instagram (fork AutoVenta, F4, migración 9914).
 *
 * Tres pasos, todos desde el cron de cada minuto: programar lo aprobado, seguir
 * lo programado y avisar lo que falló. Lo que falla vuelve a borrador: para que
 * salga, una persona la tiene que aprobar de nuevo.
 *
 * No publica dos veces: cada aprobación tiene una referencia propia, el
 * proveedor no crea dos envíos con la misma, y antes de repetir un intento se
 * busca si el anterior llegó.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";

import {
  buscarEnvio,
  cancelarEnvio,
  credencialParaPublicar,
  ErrorDePublicacion,
  estadoDelEnvio,
  programarEnvio,
} from "@/lib/channels/social/autoventa-publicaciones";
import { logger } from "@/lib/logger";

import { BUCKET_DE_PIEZAS, leerUnidad } from "./archivo";
import { piezaVigente, type FormatoDePieza, type Pieza } from "./reglas";
import { SQL_POR_PROGRAMAR, SQL_TOMAR_ENVIO } from "./sql";

const POR_PASADA = 20;
const MAX_INTENTOS = 6;
/** Pasado este tiempo sin respuesta de Instagram, se deja de esperar. */
const HORAS_DE_ESPERA = 24;

/** Claves en portugués: la tarjeta las traduce. El aviso de la Central va en español. */
export const FALLA = {
  conexion: "A conexão do Instagram não está disponível.",
  rechazo: "O Instagram não aceitou a publicação.",
  tiempo: "Não deu para programar a tempo.",
  unidad: "A unidade mudou ou não está mais disponível.",
  archivo: "A imagem não está mais disponível.",
} as const;
const EN_ESPANOL: Record<string, string> = {
  [FALLA.conexion]: "La conexión de Instagram no está disponible. Revisala en Conexiones.",
  [FALLA.rechazo]: "Instagram no aceptó la publicación.",
  [FALLA.tiempo]: "No se pudo programar a tiempo. Antes de volver a aprobarla, fijate en Instagram que no haya salido.",
  [FALLA.unidad]: "La unidad cambió de precio o de kilómetros, o ya no está disponible. Actualizá la pieza antes de aprobarla.",
  [FALLA.archivo]: "La imagen ya no está disponible. Creá la pieza de nuevo.",
};

type Deps = { pool: pg.Pool; admin: SupabaseClient };
type Fila = {
  id: string;
  organization_id: string;
  formato: FormatoDePieza;
  copy: string;
  archivos: string[];
  pieza: Pieza | null;
  product_id: string | null;
  prevista_para: Date;
  aprobada_en: string;
  aprobacion: string;
  channel_session_id: string;
  intentos: number;
};

/** Vuelve a borrador con el motivo, y lo cuenta en la Central. */
async function fallar({ pool }: Deps, p: { id: string; organization_id: string }, frase: string, detalle: string | null): Promise<void> {
  const corto = detalle?.slice(0, 500) ?? null;
  const { rows } = await pool.query<{ gancho: string }>(
    `update public.autoventa_publicaciones
        set estado = 'borrador', externo_id = null, envio_error = $3, envio_detalle = $4
      where id = $1 and organization_id = $2 and estado in ('aprobada', 'programada') returning gancho`,
    [p.id, p.organization_id, frase, corto],
  );
  if (!rows[0]) return;
  await pool.query(
    `insert into public.agent_inbox_items (organization_id, kind, severity, title, body, ref_kind, ref_id)
     values ($1, 'other', 'warn', 'Una publicación no salió en Instagram', $2, null, null)`,
    [p.organization_id, `«${rows[0].gancho}» volvió a borrador. ${EN_ESPANOL[frase] ?? frase}${corto ? ` Detalle: ${corto}` : ""} Está en CRM › Contenido.`],
  );
}

async function aBorrador(pool: pg.Pool, org: string, id: string): Promise<void> {
  await pool.query(
    `update public.autoventa_publicaciones set estado = 'borrador', externo_id = null
      where id = $1 and organization_id = $2 and estado = 'programada'`,
    [id, org],
  );
}

async function unidadVigente({ admin }: Deps, p: Pick<Fila, "organization_id" | "product_id" | "pieza">): Promise<boolean> {
  if (!p.pieza) return true;
  return piezaVigente(p.pieza, p.product_id ? await leerUnidad(admin, p.organization_id, p.product_id) : null);
}

async function programarUna(d: Deps, p: Fila): Promise<void> {
  const { rows } = await d.pool.query<{ envio_intentos: number }>(SQL_TOMAR_ENVIO, [p.id, p.organization_id, p.aprobada_en]);
  if (!rows[0]) return;
  const intento = rows[0].envio_intentos;
  const credencial = await credencialParaPublicar(d.admin, p.organization_id, p.channel_session_id);
  if (!credencial) return fallar(d, p, FALLA.conexion, null);
  const referencia = `${p.id}:${p.aprobacion}`;

  let externo: string | null = null;
  try {
    if (intento > 1) externo = await buscarEnvio(credencial.clave, referencia);
    if (!externo) {
      if (p.prevista_para.getTime() < Date.now() + 60_000) return fallar(d, p, FALLA.tiempo, null);
      if (!(await unidadVigente(d, p))) return fallar(d, p, FALLA.unidad, null);
      const ruta = p.archivos[0]!;
      // La columna no la escribe la pantalla, pero se lee con permiso de servicio.
      const archivo = ruta.startsWith(`${p.organization_id}/${p.id}/`)
        ? await d.admin.storage.from(BUCKET_DE_PIEZAS).download(ruta)
        : null;
      if (!archivo?.data) return fallar(d, p, FALLA.archivo, null);
      externo = await programarEnvio(credencial.clave, {
        cuenta: credencial.cuenta,
        referencia,
        imagen: Buffer.from(await archivo.data.arrayBuffer()),
        copy: p.copy,
        historia: p.formato === "historia",
        cuando: p.prevista_para.toISOString(),
      });
    }
  } catch (err) {
    const detalle = err instanceof Error ? err.message : String(err);
    logger.warn("[autoventa/publicar] intento fallido", { publicacionId: p.id, intento, error: detalle });
    if (err instanceof ErrorDePublicacion && err.definitivo) {
      return fallar(d, p, err.estado === 401 || err.estado === 403 ? FALLA.conexion : FALLA.rechazo, detalle);
    }
    if (intento >= MAX_INTENTOS) return fallar(d, p, FALLA.tiempo, detalle);
    return;
  }

  const { rowCount } = await d.pool.query(
    `update public.autoventa_publicaciones set estado = 'programada', externo_id = $3
      where id = $1 and organization_id = $2 and estado = 'aprobada' and aprobada_en = $4::timestamptz`,
    [p.id, p.organization_id, externo, p.aprobada_en],
  );
  // La editaron o descartaron mientras se mandaba: lo que se programó ya no es lo aprobado.
  if (rowCount !== 1 && !(await cancelarEnvio(credencial.clave, externo))) {
    logger.error("[autoventa/publicar] salió una versión que ya no estaba aprobada", { publicacionId: p.id });
  }
}

export async function programarAprobadas(d: Deps): Promise<number> {
  const { rows } = await d.pool.query<Fila>(SQL_POR_PROGRAMAR, [POR_PASADA]);
  await Promise.all(
    rows.map((p) =>
      programarUna(d, p).catch((err) =>
        logger.error("[autoventa/publicar] no se pudo programar", { publicacionId: p.id, error: err instanceof Error ? err.message : String(err) }),
      ),
    ),
  );
  return rows.length;
}

type EnCurso = Pick<Fila, "id" | "organization_id" | "product_id" | "pieza" | "prevista_para"> & {
  externo_id: string;
  channel_session_id: string | null;
  prendida: boolean;
};

async function seguirUna(d: Deps, p: EnCurso): Promise<void> {
  const falta = p.prevista_para.getTime() - Date.now();
  if (falta > 0 && p.prendida && (await unidadVigente(d, p))) return;
  const credencial = p.channel_session_id ? await credencialParaPublicar(d.admin, p.organization_id, p.channel_session_id) : null;
  if (!credencial) {
    // Sin clave no se puede preguntar ni frenar; se avisa cuando ya debería haber salido.
    if (falta < -3_600_000) await fallar(d, p, FALLA.conexion, null);
    return;
  }
  if (falta > 0) {
    if (!(await cancelarEnvio(credencial.clave, p.externo_id))) return;
    if (p.prendida) return fallar(d, p, FALLA.unidad, null);
    // Apagaron la publicación: lo programado se frena, y no es una falla para avisar.
    await aBorrador(d.pool, p.organization_id, p.id);
    return;
  }
  const estado = await estadoDelEnvio(credencial.clave, p.externo_id);
  if (estado.tipo === "publicada") {
    await d.pool.query(
      `update public.autoventa_publicaciones set estado = 'publicada', publicada_en = now(), publicada_url = $3
        where id = $1 and organization_id = $2 and estado = 'programada'`,
      [p.id, p.organization_id, estado.url],
    );
    return;
  }
  const vencida = falta < -HORAS_DE_ESPERA * 3_600_000;
  if (estado.tipo === "pendiente" && !vencida) return;
  // Se borra también lo fallido: si quedara en la cola, podría salir después de haber avisado que no.
  if (await cancelarEnvio(credencial.clave, p.externo_id)) {
    await fallar(d, p, estado.tipo === "fallo" ? FALLA.rechazo : FALLA.tiempo, estado.tipo === "fallo" ? estado.detalle : null);
  }
}

export async function seguirProgramadas(d: Deps): Promise<number> {
  const { rows } = await d.pool.query<EnCurso>(
    `select p.id, p.organization_id, p.product_id, p.pieza, p.prevista_para, p.externo_id, c.channel_session_id,
            coalesce(c.publicar, false) as prendida
       from public.autoventa_publicaciones p
       left join public.autoventa_publicacion c on c.organization_id = p.organization_id
      where p.estado = 'programada' and p.externo_id is not null
      order by p.prevista_para limit 200`,
  );
  for (let i = 0; i < rows.length; i += 10) {
    await Promise.all(
      rows.slice(i, i + 10).map((p) =>
        seguirUna(d, p).catch((err) =>
          logger.warn("[autoventa/publicar] sin novedades del envío", { publicacionId: p.id, error: err instanceof Error ? err.message : String(err) }),
        ),
      ),
    );
  }
  return rows.length;
}

/** El botón "Cancelar" de la tarjeta: la frena en el proveedor y vuelve a borrador. */
export async function cancelarProgramada(d: Deps, org: string, id: string): Promise<"ok" | "ya_salio" | "no_encontrada" | "fallo"> {
  const { rows } = await d.pool.query<{ externo_id: string | null; channel_session_id: string | null }>(
    `select p.externo_id, c.channel_session_id from public.autoventa_publicaciones p
       left join public.autoventa_publicacion c on c.organization_id = p.organization_id
      where p.id = $1 and p.organization_id = $2 and p.estado = 'programada'`,
    [id, org],
  );
  const p = rows[0];
  if (!p) return "no_encontrada";
  try {
    const credencial = p.channel_session_id ? await credencialParaPublicar(d.admin, org, p.channel_session_id) : null;
    if (!credencial || !p.externo_id) return "fallo";
    if (!(await cancelarEnvio(credencial.clave, p.externo_id))) return "ya_salio";
  } catch (err) {
    logger.warn("[autoventa/publicar] no se pudo cancelar", { publicacionId: id, error: err instanceof Error ? err.message : String(err) });
    return "fallo";
  }
  await aBorrador(d.pool, org, id);
  return "ok";
}
