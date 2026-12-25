/**
 * Publicar en Instagram — fork AutoVenta, F4 (migración 9919).
 *
 * El original solo usa este proveedor para mensajes, por la v1. Publicar va por
 * la v2: la v1 deja de funcionar en marzo de 2027. La clave y las cuentas son
 * las mismas que ya conectó la agencia.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { SOCIAL_PROVIDER } from "./catalog";
import { readSocialIntegration } from "./store";

/** `definitivo`: repetir el mismo pedido no lo va a arreglar. */
export class ErrorDePublicacion extends Error {
  constructor(
    message: string,
    public definitivo: boolean,
    public estado = 0,
  ) {
    super(message);
  }
}

const esquemaDeError = z.object({
  error: z.object({ message: z.string().optional(), retryable: z.boolean().optional() }),
});

/**
 * La v2 atiende solo en este host: en el que usa el resto del CRM para la v1
 * (`zernioBaseUrl`) responde 404 (comprobado el 2026-12-23). La variable es la
 * misma, para apuntar los dos a un servidor de prueba.
 */
const base = () => process.env.ZERNIO_API_BASE_URL?.trim() || "https://api.zernio.com";

async function pedir(
  clave: string,
  ruta: string,
  e: { metodo?: "GET" | "POST" | "DELETE"; json?: unknown; archivo?: { bytes: Buffer; nombre: string }; unico?: string } = {},
): Promise<unknown> {
  const headers: Record<string, string> = { Authorization: `Bearer ${clave}` };
  if (e.unico) headers["Idempotency-Key"] = e.unico;
  let body: BodyInit | undefined;
  if (e.archivo) {
    headers["Content-Type"] = "image/jpeg";
    headers["X-Filename"] = encodeURIComponent(e.archivo.nombre);
    body = new Uint8Array(e.archivo.bytes);
  } else if (e.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(e.json);
  }
  let r: Response;
  try {
    // Origen fijo y sin seguir redirecciones: la clave no viaja a otro servidor.
    r = await fetch(`${base()}/v2/${ruta}`, {
      method: e.metodo ?? "GET",
      headers,
      body,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch (err) {
    throw new ErrorDePublicacion(err instanceof Error ? err.message : String(err), false);
  }
  const datos: unknown = await r.json().catch(() => null);
  if (r.ok) return datos;
  const leido = esquemaDeError.safeParse(datos);
  const reintentar = (leido.success ? leido.data.error.retryable : undefined) ?? (r.status >= 500 || r.status === 429);
  throw new ErrorDePublicacion(
    (leido.success && leido.data.error.message) || `HTTP ${r.status}`,
    !reintentar,
    r.status,
  );
}

const esquemaDePost = z.object({
  id: z.string().min(1),
  platforms: z
    .array(
      z.object({
        status: z.string(),
        platformPostUrl: z.string().nullish(),
        error: z.unknown().optional(),
        hold: z.object({ reason: z.string().optional() }).nullish(),
      }),
    )
    .default([]),
});

export type EstadoDelEnvio =
  | { tipo: "pendiente" }
  | { tipo: "publicada"; url: string | null }
  | { tipo: "fallo"; detalle: string };

function mensajeDe(error: unknown): string {
  if (typeof error === "string") return error;
  const m = (error as { message?: unknown } | null | undefined)?.message;
  return typeof m === "string" ? m : "";
}

const parsear = <T extends z.ZodTypeAny>(esquema: T, datos: unknown): z.infer<T> => {
  const r = esquema.safeParse(datos);
  // Un 200 que no se entiende pudo haber hecho efecto: se vuelve a consultar, no se da por perdido.
  if (!r.success) throw new ErrorDePublicacion("respuesta inesperada del proveedor", false);
  return r.data as z.infer<T>;
};

/** Busca un envio por la referencia nuestra: así un corte de red no publica dos veces. */
export async function buscarEnvio(clave: string, referencia: string): Promise<string | null> {
  const r = parsear(
    z.object({ data: z.array(z.object({ id: z.string() })) }),
    await pedir(clave, `posts?externalId=${encodeURIComponent(referencia)}&limit=1`),
  );
  return r.data[0]?.id ?? null;
}

export async function programarEnvio(
  clave: string,
  e: { cuenta: string; referencia: string; imagen: Buffer; copy: string; historia: boolean; cuando: string },
): Promise<string> {
  const subida = parsear(
    z.object({ url: z.string().url() }),
    await pedir(clave, "media/uploads", {
      metodo: "POST",
      archivo: { bytes: e.imagen, nombre: `${e.referencia.replace(/[^\w-]/g, "-")}.jpg` },
      unico: `${e.referencia}:archivo`,
    }),
  );
  const post = parsear(
    esquemaDePost,
    await pedir(clave, "posts", {
      metodo: "POST",
      unico: e.referencia,
      json: {
        // La historia no muestra texto en Instagram.
        ...(e.historia ? {} : { content: e.copy }),
        mediaItems: [{ type: "image", url: subida.url }],
        platforms: [
          {
            platform: "instagram",
            accountId: e.cuenta,
            ...(e.historia ? { platformOptions: { contentType: "story" } } : {}),
          },
        ],
        scheduledFor: e.cuando,
        externalId: e.referencia,
      },
    }),
  );
  return post.id;
}

export async function estadoDelEnvio(clave: string, id: string): Promise<EstadoDelEnvio> {
  let datos: unknown;
  try {
    datos = await pedir(clave, `posts/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof ErrorDePublicacion && err.estado === 404) return { tipo: "fallo", detalle: "El envío ya no existe." };
    throw err;
  }
  const destino = parsear(esquemaDePost, datos).platforms[0];
  if (destino?.status === "published") {
    const url = destino.platformPostUrl;
    return { tipo: "publicada", url: url?.startsWith("https://") ? url : null };
  }
  if (destino?.status === "failed" || destino?.status === "cancelled") {
    return { tipo: "fallo", detalle: mensajeDe(destino.error) || "El proveedor la canceló." };
  }
  // Queda retenida hasta que alguien reconecte la cuenta: esperar no alcanza.
  if (destino?.hold) return { tipo: "fallo", detalle: "La cuenta de Instagram está desconectada." };
  return { tipo: "pendiente" };
}

/** `false` si ya salió o está saliendo: eso no se puede frenar desde acá. */
export async function cancelarEnvio(clave: string, id: string): Promise<boolean> {
  try {
    await pedir(clave, `posts/${encodeURIComponent(id)}`, { metodo: "DELETE" });
    return true;
  } catch (err) {
    if (err instanceof ErrorDePublicacion && err.estado === 404) return true;
    if (err instanceof ErrorDePublicacion && err.estado === 400) return false;
    throw err;
  }
}

export type CuentaDeInstagram = { id: string; nombre: string };

/** Las conexiones de Instagram de la agencia que pueden publicar. */
export async function cuentasDeInstagram(admin: SupabaseClient, organizationId: string): Promise<CuentaDeInstagram[]> {
  const { data, error } = await admin
    .from("channel_sessions")
    .select("id, display_name")
    .eq("organization_id", organizationId)
    .eq("provider", SOCIAL_PROVIDER)
    .eq("metadata->>social_platform", "instagram")
    .eq("status", "WORKING")
    .is("archived_at", null)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`cuentas_de_instagram: ${error.message}`);
  return (data ?? []).map((c) => ({
    id: c.id as string,
    nombre: ((c.display_name as string | null) ?? "Instagram").replace(/^instagram\s*·\s*/i, ""),
  }));
}

/** La clave y la cuenta para publicar por esa conexión, o null si ya no sirve. */
export async function credencialParaPublicar(
  admin: SupabaseClient,
  organizationId: string,
  sesionId: string,
): Promise<{ clave: string; cuenta: string } | null> {
  const [{ data, error }, integracion] = await Promise.all([
    admin
      .from("channel_sessions")
      .select("zernio_account_id")
      .eq("organization_id", organizationId)
      .eq("id", sesionId)
      .eq("provider", SOCIAL_PROVIDER)
      .eq("metadata->>social_platform", "instagram")
      .is("archived_at", null)
      .maybeSingle(),
    readSocialIntegration(admin, organizationId),
  ]);
  if (error) throw new Error(`credencial_para_publicar: ${error.message}`);
  const cuenta = (data as { zernio_account_id: string | null } | null)?.zernio_account_id;
  return cuenta && integracion ? { clave: integracion.key, cuenta } : null;
}
