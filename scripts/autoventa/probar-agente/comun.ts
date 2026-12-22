/** Lo que comparten la siembra y el runner de las pruebas del agente (fork AutoVenta, F2). */
import * as fs from "node:fs";
import * as path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { promptDeConcesionaria } from "@/lib/onboarding/prompt-de-concesionaria";

export const CARPETA = path.join(process.cwd(), "tests/autoventa-agente");
export const ESTADO = path.join(CARPETA, ".estado.json");
export const SLUG = "qa-agente-autoventa";

export interface Estado {
  organizationId: string;
  agentId: string;
  versionId: string;
  token: string;
}

export interface UnidadDePrueba {
  codigo: string;
  marca: string;
  modelo: string;
  version: string;
  anio: number;
  kilometros: number;
  combustible: string;
  transmision: string;
  color: string;
  condicion: string;
  categoria: string;
  precio: number;
  moneda: string;
  estado: string;
}

/** Las pruebas crean datos y gastan tokens: solo contra esta máquina, nunca producción. */
export function exigirLocal(url: string): string {
  const host = new URL(url).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`Las pruebas del agente solo corren en local, y "${host}" no lo es.`);
  }
  return url;
}

export function clienteLocal(): SupabaseClient {
  const env = process.env;
  const url = exigirLocal(env.AUTOVENTA_PRUEBAS_SUPABASE_URL ?? "http://127.0.0.1:54321");
  const clave = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!clave) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en .env.local.");
  return createClient(url, clave, { auth: { autoRefreshToken: false, persistSession: false } });
}

export function leerStock(): UnidadDePrueba[] {
  return JSON.parse(fs.readFileSync(path.join(CARPETA, "stock.json"), "utf8")) as UnidadDePrueba[];
}

/** El prompt que recibe una agencia nueva, tal como sale del código de esta rama. */
export function promptDeLaRama(): string {
  return promptDeConcesionaria({
    negocio: "Automotores Prueba",
    queVende: "la venta de autos y camionetas usados",
    provincia: "Neuquén",
    tono: "ecommerce_friendly",
  });
}

export function exigir<T>(r: { data: T; error: { message: string } | null }, que: string): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(`${que}: ${r.error?.message ?? "sin datos"}`);
  return r.data as NonNullable<T>;
}
