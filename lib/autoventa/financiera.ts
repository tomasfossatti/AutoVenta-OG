/**
 * La conexión de cada agencia con su financiera — fork AutoVenta (migration 9917).
 *
 * Dos llaves: `AUTOVENTA_COTIZADOR=decreditos` prende la conexión real en la
 * instalación, y va recién con el permiso de Decreditos; `activa` la prende cada
 * agencia, con su propio usuario.
 *
 * ⚠️ Service role: toda consulta filtra `organization_id`, que viene de la sesión
 * o del turno. Las credenciales nunca vuelven a la pantalla ni van al log.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { abrirAvisoDeFinanciera, cerrarAvisoDeFinanciera } from "@/lib/autoventa/avisos-de-financiacion";
import { bufToBytea, byteaToBuffer, decryptKey, encryptKey } from "@/lib/crypto/aes_gcm";
import { logger } from "@/lib/logger";

import { ErrorDeFuente, fuenteDecreditos, type CodigoDeError, type Credenciales } from "./cotizador/conexion-decreditos";
import type { FuenteDeCotizacion } from "./cotizador/fuente";
import { fuenteSimulada, modoDelCotizador } from "./cotizador/simulado";

export const cambioDeFinancieraSchema = z
  .object({
    usuario: z.string().trim().min(1).max(200).optional(),
    clave: z.string().min(1).max(200).optional(),
    activa: z.boolean(),
  })
  .strict()
  .refine((c) => (c.usuario === undefined) === (c.clave === undefined));
export type CambioDeFinanciera = z.infer<typeof cambioDeFinancieraSchema>;

export interface EstadoDeFinanciera {
  /** La instalación ya tiene permiso para consultar a Decreditos. */
  habilitada: boolean;
  cargada: boolean;
  activa: boolean;
  actualizada_en: string | null;
  ultimo_error: CodigoDeError | null;
  ultimo_error_en: string | null;
}

export async function estadoDeFinanciera(admin: SupabaseClient, organizationId: string): Promise<EstadoDeFinanciera> {
  const { data, error } = await admin
    .from("autoventa_financieras")
    .select("activa, updated_at, ultimo_error, ultimo_error_en")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const fila = data as { activa: boolean; updated_at: string; ultimo_error: CodigoDeError | null; ultimo_error_en: string | null } | null;
  return {
    habilitada: modoDelCotizador() === "decreditos",
    cargada: fila !== null,
    activa: fila?.activa ?? false,
    actualizada_en: fila?.updated_at ?? null,
    ultimo_error: fila?.ultimo_error ?? null,
    ultimo_error_en: fila?.ultimo_error_en ?? null,
  };
}

/** `false` = quiso prenderla sin haber cargado nunca las credenciales. */
export async function guardarFinanciera(
  admin: SupabaseClient,
  organizationId: string,
  cambio: CambioDeFinanciera,
  usuarioId: string,
): Promise<boolean> {
  const comun = { activa: cambio.activa, actualizada_por: usuarioId };
  if (cambio.usuario !== undefined && cambio.clave !== undefined) {
    const c = encryptKey(JSON.stringify({ usuario: cambio.usuario, clave: cambio.clave } satisfies Credenciales));
    const { error } = await admin.from("autoventa_financieras").upsert(
      {
        organization_id: organizationId,
        credenciales_encrypted: bufToBytea(c.ciphertext),
        credenciales_iv: bufToBytea(c.iv),
        credenciales_tag: bufToBytea(c.tag),
        ultimo_error: null,
        ultimo_error_en: null,
        updated_at: new Date().toISOString(),
        ...comun,
      },
      { onConflict: "organization_id" },
    );
    if (error) throw new Error(error.message);
    await cerrarAvisoDeFinanciera(admin, organizationId);
    return true;
  }
  const { data, error } = await admin.from("autoventa_financieras").update(comun).eq("organization_id", organizationId).select("organization_id");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown[]).length > 0;
}

export async function borrarFinanciera(admin: SupabaseClient, organizationId: string): Promise<void> {
  const { error } = await admin.from("autoventa_financieras").delete().eq("organization_id", organizationId);
  if (error) throw new Error(error.message);
  await cerrarAvisoDeFinanciera(admin, organizationId);
}

/** De dónde cotiza esta agencia, o `null` si no cotiza. */
export async function fuenteDeLaAgencia(admin: SupabaseClient, organizationId: string): Promise<FuenteDeCotizacion | null> {
  const modo = modoDelCotizador();
  if (modo === null) return null;
  if (modo === "simulado") return fuenteSimulada;
  const { data, error } = await admin
    .from("autoventa_financieras")
    .select("credenciales_encrypted, credenciales_iv, credenciales_tag")
    .eq("organization_id", organizationId)
    .eq("activa", true)
    .maybeSingle();
  if (error) {
    logger.error("[autoventa/financiera] no se pudo leer la conexión", { erro: error.message, organization_id: organizationId });
    return null;
  }
  const fila = data as { credenciales_encrypted: unknown; credenciales_iv: unknown; credenciales_tag: unknown } | null;
  if (!fila) return null;
  try {
    const credenciales = JSON.parse(
      decryptKey({
        ciphertext: byteaToBuffer(fila.credenciales_encrypted),
        iv: byteaToBuffer(fila.credenciales_iv),
        tag: byteaToBuffer(fila.credenciales_tag),
      }),
    ) as Credenciales;
    return fuenteDecreditos(credenciales);
  } catch {
    // Cambió `AI_CRED_AES_KEY`: hay que cargarlas de nuevo.
    await registrarFalla(admin, organizationId, new ErrorDeFuente("credenciales_ilegibles", "lectura de credenciales"));
    return null;
  }
}

/** Deja la falla en la pantalla de la financiera y avisa una sola vez mientras siga abierta. */
export async function registrarFalla(admin: SupabaseClient, organizationId: string, err: unknown): Promise<void> {
  const falla = err instanceof ErrorDeFuente ? err : new ErrorDeFuente("error_de_la_financiera", "cotización");
  logger.warn("[autoventa/financiera] no se pudo cotizar", { codigo: falla.codigo, paso: falla.paso, organization_id: organizationId });
  const { error } = await admin
    .from("autoventa_financieras")
    .update({ ultimo_error: falla.codigo, ultimo_error_en: new Date().toISOString() })
    .eq("organization_id", organizationId);
  if (error) logger.error("[autoventa/financiera] no se guardó la falla", { erro: error.message });
  await abrirAvisoDeFinanciera(admin, organizationId);
}

export async function registrarExito(admin: SupabaseClient, organizationId: string): Promise<void> {
  const { data } = await admin
    .from("autoventa_financieras")
    .update({ ultimo_error: null, ultimo_error_en: null })
    .eq("organization_id", organizationId)
    .not("ultimo_error", "is", null)
    .select("organization_id");
  if (((data ?? []) as unknown[]).length > 0) await cerrarAvisoDeFinanciera(admin, organizationId);
}
