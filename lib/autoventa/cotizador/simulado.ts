/**
 * Fuente simulada — fork AutoVenta. Valores INVENTADOS para probar el recorrido.
 *
 * Solo se activa en una instalación local (`modoDelCotizador`), y cada mensaje
 * sale marcado como prueba: un número inventado nunca llega a un cliente.
 */
import type { FuenteDeCotizacion } from "./fuente";

export const AVISO_DE_PRUEBA = "[PRUEBA: valores inventados]";

export const fuenteSimulada: FuenteDeCotizacion = {
  nombre: "simulado",
  politica: async () => ({ maxLtv: 70, maxFin: 55_000_000, maxPlazo: 60 }),
  buscarModelos: async () => [
    { codia: 1, marca: "FIAT", descripcion: "STRADA 1.3 FIRE FLY FREEDOM CD" },
    { codia: 2, marca: "FIAT", descripcion: "STRADA 1.3 FIRE FLY VOLCANO CD CVT" },
  ],
  valor: async () => 50_000_000,
  cuotas: async (_modelo, _v, capital) =>
    [12, 24, 36, 48, 60].map((plazo) => ({ plazo, cuotas: [Math.round((capital / plazo) * (1 + plazo / 30))] })),
};

const LOCALES = new Set(["localhost", "127.0.0.1"]);

/**
 * Qué cotizador prende esta instalación (`AUTOVENTA_COTIZADOR`), o `null` si está
 * apagado. El simulado se cierra por la URL y no solo por `NODE_ENV`, que el
 * worker no declara.
 */
export function modoDelCotizador(
  entorno: Record<string, string | undefined> = process.env,
): FuenteDeCotizacion["nombre"] | null {
  if (entorno.AUTOVENTA_COTIZADOR === "decreditos") return "decreditos";
  if (entorno.AUTOVENTA_COTIZADOR !== "simulado" || entorno.NODE_ENV === "production") return null;
  try {
    return LOCALES.has(new URL(entorno.NEXT_PUBLIC_APP_URL ?? "").hostname) ? "simulado" : null;
  } catch {
    return null;
  }
}
