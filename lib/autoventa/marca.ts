/**
 * La marca de la agencia en un solo guardado (fork AutoVenta): lo que pide el paso
 * "Tu marca" del alta y la pantalla "Logo, colores y datos" del catálogo.
 *
 * Cada dato va a la casa que ya tenía, sin copia nueva:
 *   nombre            → organizations.display_name
 *   color principal   → settings.branding.accent_hex (la marca del sistema)
 *   fondo y detalles  → ficha.marca
 *   dirección, horarios y lo que ofrece → ficha.negocio
 *   Instagram         → ficha.canales
 * El logo tiene su propia ruta (`/api/v1/marca/logo`), que valida los bytes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { invalidarOrg } from "@/lib/auth/cache-curto";
import { marcaDaOrganizacaoDeSettings } from "@/lib/branding/organizacao";
import { ehHexValido, normalizarHex } from "@/lib/branding/rampa";
import type { createAdminClient } from "@/lib/supabase/admin";

import { guardarSeccion, leerFicha, validarSeccion, type Ficha } from "./ficha";
import { BLANCO, type ColoresDeMarca } from "./colores-del-logo";

const hex = z.string().trim().refine(ehHexValido, "Usá un color en formato #rrggbb").transform(normalizarHex);

export const marcaDeLaAgenciaSchema = z
  .object({
    nombre: z.string().trim().min(2, "Escribí el nombre de la agencia").max(120),
    /** Ausente = la agencia no eligió colores, y lo que haya queda como está. */
    colores: z.object({ fondo: hex, principal: hex, detalle: hex }).strict().optional(),
    direccion: z.string().max(200).default(""),
    horarios: z.string().max(300).default(""),
    // Acepta el usuario, con o sin @, y también el link del perfil pegado entero.
    instagram: z
      .string()
      .max(200)
      .default("")
      .transform((v) => v.trim().replace(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "")),
    financia: z.boolean().default(false),
    toma_usados: z.boolean().default(false),
    garantia_escrita: z.boolean().default(false),
  })
  .strict();
export type MarcaDeLaAgencia = z.infer<typeof marcaDeLaAgenciaSchema>;

/** Lo que el formulario muestra al abrir. */
export interface MarcaParaEditar extends Omit<MarcaDeLaAgencia, "colores"> {
  logoUrl: string | null;
  colores: ColoresDeMarca | null;
}

export async function leerMarca(db: SupabaseClient, orgId: string, nombre: string): Promise<MarcaParaEditar> {
  const leida = await leerFicha(db, orgId);
  if (!leida.ok) throw new Error(`No se pudo leer la marca de la agencia: ${leida.error.mensaje}`);
  const { marca, negocio, canales } = leida.ficha;
  const { logoUrl, colorPrincipal } = leida.marcaDelSistema;
  const principal = colorPrincipal ?? marca.color_acento;
  return {
    nombre,
    logoUrl,
    colores: principal
      ? {
          fondo: normalizarHex(marca.color_fondo ?? BLANCO),
          principal: normalizarHex(principal),
          detalle: normalizarHex(marca.color_acento ?? principal),
        }
      : null,
    direccion: negocio.direccion ?? "",
    horarios: negocio.horarios ?? "",
    instagram: canales.instagram ?? "",
    financia: negocio.financia === true,
    toma_usados: negocio.toma_usados === true,
    garantia_escrita: negocio.garantia_escrita === true,
  };
}

/** Las secciones de la ficha con lo nuevo encima: cada una se graba entera. */
export function seccionesConLaMarca(ficha: Ficha, m: MarcaDeLaAgencia) {
  return {
    marca: { ...ficha.marca, ...(m.colores ? { color_fondo: m.colores.fondo, color_acento: m.colores.detalle } : {}) },
    negocio: {
      ...ficha.negocio,
      direccion: m.direccion,
      horarios: m.horarios,
      financia: m.financia,
      toma_usados: m.toma_usados,
      garantia_escrita: m.garantia_escrita,
    },
    canales: { ...ficha.canales, instagram: m.instagram },
  };
}

export type ResultadoDeMarca =
  | { ok: true }
  | { ok: false; motivo: "invalido"; campo: string; mensaje: string }
  | { ok: false; motivo: "sin_permiso" | "error"; detalle: string };

/**
 * Valida TODO antes de grabar la primera parte: un Instagram mal escrito no deja
 * la mitad guardada. Cada parte reemplaza lo suyo, así que repetir el guardado
 * después de una falla del banco completa lo que faltó.
 */
export async function guardarMarca(
  db: SupabaseClient,
  admin: ReturnType<typeof createAdminClient>,
  orgId: string,
  usuarioId: string,
  m: MarcaDeLaAgencia,
): Promise<ResultadoDeMarca> {
  const leida = await leerFicha(db, orgId);
  if (!leida.ok) return { ok: false, motivo: "error", detalle: leida.error.mensaje };

  const secciones = seccionesConLaMarca(leida.ficha, m);
  const nombres = ["marca", "negocio", "canales"] as const;
  for (const nombre of nombres) {
    const v = validarSeccion(nombre, secciones[nombre]);
    if (!v.ok) return { ok: false, motivo: "invalido", ...v.error };
  }

  if (m.colores) {
    const { data, error } = await admin.from("organizations").select("settings").eq("id", orgId).single();
    if (error) return { ok: false, motivo: "error", detalle: error.message };
    const actual = marcaDaOrganizacaoDeSettings(data.settings);
    if (actual?.accent_hex !== m.colores.principal) {
      // La función reemplaza la marca entera (salvo el logo): viaja lo que ya había.
      const { data: filas, error: falla } = await admin.rpc("fn_definir_marca_da_organizacao", {
        p_org: orgId,
        p_actor: usuarioId,
        p_marca: {
          app_name: actual?.app_name ?? null,
          accent_hex: m.colores.principal,
          accent_dark_hex: actual?.accent_dark_hex ?? null,
          email_from_name: actual?.email_from_name ?? null,
          email_reply_to: actual?.email_reply_to ?? null,
          updated_by: usuarioId,
          updated_at: new Date().toISOString(),
        },
      });
      if (falla) return { ok: false, motivo: falla.code === "42501" ? "sin_permiso" : "error", detalle: falla.message };
      if (filas !== 1) return { ok: false, motivo: "error", detalle: "la organización no se actualizó" };
    }
  }

  for (const nombre of nombres) {
    const r = await guardarSeccion(db, orgId, nombre, secciones[nombre], usuarioId);
    if (!r.ok) {
      return r.motivo === "invalido"
        ? { ok: false, motivo: "invalido", ...r.error }
        : { ok: false, motivo: r.motivo === "sin_permiso" ? "sin_permiso" : "error", detalle: `sección ${nombre}` };
    }
  }

  const { data: filas, error } = await admin
    .from("organizations")
    .update({ display_name: m.nombre })
    .eq("id", orgId)
    .select("id");
  invalidarOrg(orgId);
  if (error) return { ok: false, motivo: "error", detalle: error.message };
  if (filas.length !== 1) return { ok: false, motivo: "error", detalle: "el nombre no se actualizó" };
  return { ok: true };
}
