/**
 * Las reglas de las piezas y de la publicación (fork AutoVenta, F4, migración
 * 9918). Puro: lo usan el servidor, la pantalla y los tests.
 */
import type { Formato } from "@/lib/autoventa/contenido/reglas";
import { sumarDias } from "@/lib/autoventa/contenido/reglas";
import { diaNoFuso, diaSeguinte, instanteDaHoraMarcada } from "@/lib/operacao/regras";

export const MEDIDAS = { post: { width: 1080, height: 1350 }, historia: { width: 1080, height: 1920 } } as const;
export type FormatoDePieza = keyof typeof MEDIDAS;
export const llevaPieza = (f: Formato): f is FormatoDePieza => f === "post" || f === "historia";

export const VARIANTES = ["franja", "completa", "marco"] as const;
export type Variante = (typeof VARIANTES)[number];

/** El mismo auto sale siempre igual, y autos distintos se reparten los diseños. */
export function varianteDe(productId: string): Variante {
  return VARIANTES[parseInt(productId.slice(-4), 16) % VARIANTES.length] ?? "franja";
}
export function varianteSiguiente(v: Variante | null): Variante {
  return VARIANTES[((v ? VARIANTES.indexOf(v) : -1) + 1) % VARIANTES.length]!;
}

/** Lo que la imagen muestra y puede quedar viejo si la unidad cambia. */
export type Pieza = { variante: Variante; precio_cents: number | null; moneda: string; kilometros: number | null; tipo_de_precio?: string };
export type UnidadHoy = { disponible: boolean; precio_cents: number; moneda: string; kilometros: number | null; tipo_de_precio: string };

/** ¿La imagen aprobada sigue siendo cierta? Un precio viejo o un auto vendido no se publican. */
export function piezaVigente(p: Pieza, u: UnidadHoy | null): boolean {
  if (!u || !u.disponible || p.kilometros !== u.kilometros) return false;
  if (p.precio_cents === null) return true;
  return p.precio_cents === u.precio_cents && p.moneda === u.moneda && (p.tipo_de_precio ?? "total") === u.tipo_de_precio;
}

/** Los minutos que hacen falta para programarla sin que la hora se pase en el medio. */
export const MINUTOS_DE_MARGEN = 5;

export type Traba = "apagada" | "sin_archivo" | "por_completar" | "fecha_pasada";

/** Por qué una publicación aprobada no va a salir sola, o null si sale. */
export function trabaParaPublicar(
  p: { formato: Formato; archivos: number; copy: string; prevista_para: string },
  prendida: boolean,
  ahora: Date,
): Traba | null {
  if (!prendida) return "apagada";
  if (!llevaPieza(p.formato) || p.archivos === 0) return "sin_archivo";
  if (/\[\s*completar/i.test(p.copy)) return "por_completar";
  if (Date.parse(p.prevista_para) < ahora.getTime() + MINUTOS_DE_MARGEN * 60_000) return "fecha_pasada";
  return null;
}

/**
 * El primer día libre, desde mañana y hasta el domingo de la semana que viene
 * (lo que muestra la pantalla). `ocupados` son los días que ya tienen una unidad nueva.
 */
export function diaParaLaUnidad(ahora: Date, huso: string, proximoLunes: string, ocupados: ReadonlySet<string>): string {
  const ultimo = sumarDias(proximoLunes, 6);
  const manana = diaSeguinte(diaNoFuso(ahora, huso));
  for (let d = manana; d <= ultimo; d = diaSeguinte(d)) if (!ocupados.has(d)) return d;
  return manana;
}
export const horarioDe = (dia: string, formato: FormatoDePieza, huso: string) =>
  instanteDaHoraMarcada(dia, formato === "post" ? 12 : 18, huso).toISOString();

