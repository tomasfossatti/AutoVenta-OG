/**
 * FORK AUTOVENTA — etapa 4 del stock por fotos: lo que el grupo dice de una
 * unidad que ya está cargada. Reglas puras, sin banco.
 *
 * En el mismo grupo donde llegan las fotos, la agencia avisa cuando un auto se
 * vende, se reserva, vuelve a estar disponible o cambia de precio. Este módulo
 * lee esas frases y propone la unidad; la persona confirma en la pantalla. Nada
 * se aplica solo: un "vendida" leído mal sacaría un auto del catálogo y el
 * asistente dejaría de ofrecerlo.
 *
 * Sin IA a propósito: las frases son pocas y conocidas, la regla cuesta cero y
 * hace siempre lo mismo. Lo que la regla no entiende queda fuera de la lista y
 * la persona lo cambia desde la ficha, como siempre.
 *
 * La unidad sale, en este orden:
 *   1. de la RESPUESTA: el mensaje responde a una foto (o al texto) de un lote
 *      que ya se cargó, o a una novedad ya aplicada. Es la forma segura;
 *   2. del NOMBRE: el modelo escrito en el mensaje coincide con UNA sola unidad.
 *      Si empatan dos, no propone ninguna y la persona elige.
 */
import { z } from "zod";

import { MONEDAS_DEL_VEHICULO, type EstadoDelVehiculo, type MonedaDelVehiculo } from "@/lib/catalogo/vehiculo";

import { monedaDeLaLectura, precioDeLaLectura } from "./carga-desde-fotos";

/** Los estados que una frase del grupo puede proponer. La seña tiene su propio flujo, con comprobante. */
export const ESTADOS_DE_NOVEDAD = ["vendido", "reservado", "disponible"] as const satisfies readonly EstadoDelVehiculo[];
export type EstadoDeNovedad = (typeof ESTADOS_DE_NOVEDAD)[number];

/** Novedades que la tarjeta muestra de una vez. */
export const NOVEDADES_EN_PANTALLA = 20;
/** Unidades que la tarjeta ofrece para elegir. */
export const UNIDADES_PARA_ELEGIR = 500;
/** Un precio de más de esto es una lectura equivocada (un teléfono, un DNI). */
const PRECIO_MAXIMO = 9_999_999_999;
/** Ningún auto vale menos que esto en ninguna moneda: "28" solo es "28 mil" sin decirlo, y la regla no adivina. */
const PRECIO_MINIMO = 1_000;

export interface PrecioDeNovedad {
  /** Pesos o dólares enteros, en centavos (la unidad del catálogo). */
  cents: number;
  /** Nula cuando el mensaje no dice la moneda ("28 mil"): vale la de la unidad. */
  moneda: MonedaDelVehiculo | null;
}

export interface LecturaDeNovedad {
  estado: EstadoDeNovedad | null;
  precio: PrecioDeNovedad | null;
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** "no se vendió", "todavía no está vendida", "sin reservar": la palabra está, el hecho no. */
function negada(antes: string): boolean {
  const palabras = antes.trim().split(/\s+/).slice(-3);
  return palabras.includes("no") || palabras.includes("sin");
}

const DISPONIBLE =
  /\b(se cayo la (venta|reserva|sena)|cayo la (venta|reserva|sena)|disponible (de nuevo|otra vez|nuevamente)|vuelve a estar disponible|vuelve (al stock|a la venta)|de nuevo (a la venta|disponible)|liberad[oa])\b/;
const VENDIDO = /\b(vendid[oa]s?|se vendio|vendimos|vendi)\b/;
const RESERVADO = /\b(reservad[oa]s?|se reservo|reservaron|reservamos|senad[oa]s?|se seno|senaron)\b/;

function estadoDelTexto(t: string): EstadoDeNovedad | null {
  // Primero lo que vuelve: "se cayó la venta" contiene "venta" y no es una venta.
  const disponible = DISPONIBLE.exec(t);
  if (disponible) return "disponible";
  for (const [regla, estado] of [
    [VENDIDO, "vendido"],
    [RESERVADO, "reservado"],
  ] as const) {
    const m = regla.exec(t);
    if (m && !negada(t.slice(0, m.index))) return estado;
  }
  return null;
}

/** El verbo que dice que el precio CAMBIÓ. "precio" solo no alcanza: lo trae cualquier aviso de un auto nuevo. */
const CAMBIO_DE_PRECIO =
  /\b(baja|bajo|bajamos|rebaj\w*|nuevo precio|precio nuevo|queda en|quedo en|pasa a|paso a|sube|subio|subimos|ahora)\b/;

const MONEDA = String.raw`(u\$s|us\$|u\$d|usd|\$)`;
// Sin el lookahead, "28.000 km" retrocede a "28.00" + "0 km" y esquiva el `NO_KM`.
const NUMERO = String.raw`(\d[\d.,]*)(?![\d.,])`;
const ESCALA = String.raw`(?:\s*(mil|millones|millon|palos|lucas)\b)?`;
/** "80 mil km" es kilometraje, no precio. */
const NO_KM = String.raw`(?!\s*(km|kms|kilometros)\b)`;
const DOLARES = String.raw`(dolares|dolar|usd|u\$s|verdes)`;

function aMonto(numero: string, escala: string | undefined): number | null {
  let fragmento = numero;
  if (escala === "mil" || escala === "lucas") fragmento = `${numero} mil`;
  else if (escala === "millones" || escala === "millon" || escala === "palos") fragmento = `${numero} millones`;
  const leido = precioDeLaLectura(fragmento);
  if (!leido) return null;
  const n = Number(leido.replace(/\./g, ""));
  return Number.isFinite(n) && n >= PRECIO_MINIMO && n <= PRECIO_MAXIMO ? n : null;
}

function esAnio(numero: string): boolean {
  return /^(19[5-9]\d|20\d\d)$/.test(numero);
}

/**
 * El precio escrito en el mensaje, el ÚLTIMO si hay varios ("bajó de 30 a 28
 * mil" es 28 mil). Acepta: con moneda ("U$S 28.000", "$ 9.500.000"), con escala
 * ("28 mil", "9,5 millones") o, solo si `cualquierNumero`, un número pelado que
 * no sea un año. Sin moneda escrita, la moneda queda nula.
 */
export function precioDelTexto(texto: string, cualquierNumero = false): PrecioDeNovedad | null {
  const t = normalizar(texto);
  const hallados: Array<{ indice: number; precio: PrecioDeNovedad }> = [];
  const agregar = (indice: number, monto: number | null, pista: string | null) => {
    if (monto === null) return;
    hallados.push({ indice, precio: { cents: monto * 100, moneda: pista === null ? null : monedaDeLaLectura(pista, "") } });
  };

  for (const m of t.matchAll(new RegExp(`${MONEDA}\\s*${NUMERO}${ESCALA}${NO_KM}`, "g"))) {
    agregar(m.index!, aMonto(m[2]!, m[3]), m[1]!);
  }
  for (const m of t.matchAll(new RegExp(`${NUMERO}${ESCALA}\\s*${DOLARES}`, "g"))) {
    agregar(m.index!, aMonto(m[1]!, m[2]), "usd");
  }
  for (const m of t.matchAll(new RegExp(`${NUMERO}\\s*(mil|millones|millon|palos|lucas)\\b${NO_KM}`, "g"))) {
    // Ya contado con moneda delante o detrás: no repetir.
    if (hallados.some((h) => Math.abs(h.indice - m.index!) <= 5)) continue;
    agregar(m.index!, aMonto(m[1]!, m[2]), null);
  }
  if (hallados.length === 0 && cualquierNumero) {
    for (const m of t.matchAll(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d{4,})(?![\d.,])(?!\s*(km|kms|kilometros)\b)/g)) {
      if (esAnio(m[1]!)) continue;
      agregar(m.index!, aMonto(m[1]!, undefined), null);
    }
  }
  if (hallados.length === 0) return null;
  return hallados.sort((a, b) => a.indice - b.indice).at(-1)!.precio;
}

/**
 * Lo que el mensaje dice de una unidad, o nulo si no dice nada que la regla
 * entienda. `esRespuesta`: el mensaje responde a otro del grupo, así que ya se
 * sabe de qué auto habla y un número solo ("28 mil") alcanza para el precio.
 * Una pregunta ("¿se vendió la Hilux?") no es una novedad.
 */
export function leerNovedad(texto: string | null, opciones: { esRespuesta: boolean }): LecturaDeNovedad | null {
  const crudo = texto?.trim();
  if (!crudo || crudo.includes("?")) return null;
  const t = normalizar(crudo);
  const estado = estadoDelTexto(t);
  const hablaDePrecio = opciones.esRespuesta || CAMBIO_DE_PRECIO.test(t);
  const precio = hablaDePrecio ? precioDelTexto(crudo, true) : null;
  if (!estado && !precio) return null;
  return { estado, precio };
}

// ─── La unidad ──────────────────────────────────────────────────────────────

export interface UnidadDelStock {
  id: string;
  nombre: string;
  marca: string | null;
  modelo: string | null;
  version: string | null;
  anio: number | null;
  estado: EstadoDelVehiculo;
  precioCents: number;
  moneda: MonedaDelVehiculo;
}

export interface LoteParaRespuesta {
  fotos: string[];
  textos: string[];
}

/**
 * La unidad a la que apunta una respuesta: la novedad ya aplicada a la que
 * responde, la foto cargada, o cualquier mensaje (foto o texto) de un lote con
 * alguna foto cargada.
 */
export function unidadPorRespuesta(
  respondeA: string,
  lotes: readonly LoteParaRespuesta[],
  fotosCargadas: ReadonlyMap<string, string>,
  novedadesAplicadas: ReadonlyMap<string, string>,
): string | null {
  const directa = novedadesAplicadas.get(respondeA) ?? fotosCargadas.get(respondeA);
  if (directa) return directa;
  const lote = lotes.find((l) => l.fotos.includes(respondeA) || l.textos.includes(respondeA));
  if (!lote) return null;
  for (const f of lote.fotos) {
    const p = fotosCargadas.get(f);
    if (p) return p;
  }
  return null;
}

const PALABRAS_VACIAS = new Set(["con", "del", "las", "los", "una", "uno", "para", "por", "que", "the", "km", "full"]);

function palabras(texto: string | null | undefined): string[] {
  if (!texto) return [];
  return normalizar(texto)
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length >= 3 && !PALABRAS_VACIAS.has(p) && !/^\d+$/.test(p));
}

/**
 * La unidad que el mensaje nombra, cuando es UNA sola. Cuenta las palabras del
 * nombre, modelo y versión que aparecen en el mensaje (la marca sola no alcanza:
 * "Toyota" nombra a todos los Toyota) y suma el año si coincide. Las unidades
 * que ya están en el estado propuesto no compiten: "vendida la Hilux" no habla
 * de la Hilux que ya figura vendida.
 */
export function unidadPorNombre(texto: string, unidades: readonly UnidadDelStock[], estadoPropuesto: EstadoDeNovedad | null): string | null {
  const delMensaje = new Set(palabras(texto));
  const numeros = new Set(normalizar(texto).match(/\b\d{4}\b/g) ?? []);
  const puntajes: Array<{ id: string; puntos: number }> = [];
  for (const u of unidades) {
    if (estadoPropuesto && u.estado === estadoPropuesto) continue;
    const marca = new Set(palabras(u.marca));
    const fuertes = new Set([...palabras(u.nombre), ...palabras(u.modelo), ...palabras(u.version)].filter((p) => !marca.has(p)));
    const coinciden = [...fuertes].filter((p) => delMensaje.has(p)).length;
    if (coinciden === 0) continue;
    const anio = u.anio !== null && numeros.has(String(u.anio)) ? 1 : 0;
    puntajes.push({ id: u.id, puntos: coinciden * 2 + anio });
  }
  puntajes.sort((a, b) => b.puntos - a.puntos);
  const [primera, segunda] = puntajes;
  if (!primera || (segunda && segunda.puntos === primera.puntos)) return null;
  return primera.id;
}

// ─── La lista ───────────────────────────────────────────────────────────────

/** Lo mínimo de un mensaje del grupo para leerlo como novedad (es un `MensajeDelGrupo`). */
export interface MensajeParaNovedad<R> {
  id: string;
  tipo: "image" | "text";
  texto: string | null;
  enviadoEn: string;
  remitente: R;
  respondeA?: string | null;
}

export interface NovedadPendiente<R> {
  id: string;
  remitente: R;
  recibidoEn: string;
  texto: string;
  estado: EstadoDeNovedad | null;
  precio: PrecioDeNovedad | null;
  /** La unidad propuesta; nula si ni la respuesta ni el nombre la dicen. */
  unidadId: string | null;
  /** De dónde salió la unidad propuesta. */
  por: "respuesta" | "nombre" | null;
}

/**
 * Los textos del grupo que dicen algo de una unidad y todavía nadie decidió, el
 * más nuevo primero, cada uno con la unidad propuesta. Una unidad propuesta que
 * ya no está entre las que se pueden elegir (desactivada, sin ficha) no se
 * propone.
 */
export function novedadesPendientes<R>(
  mensajes: readonly MensajeParaNovedad<R>[],
  contexto: {
    lotes: readonly LoteParaRespuesta[];
    fotosCargadas: ReadonlyMap<string, string>;
    novedadesAplicadas: ReadonlyMap<string, string>;
    decididas: ReadonlySet<string>;
    unidades: readonly UnidadDelStock[];
  },
): NovedadPendiente<R>[] {
  const elegibles = new Set(contexto.unidades.map((u) => u.id));
  const salida: NovedadPendiente<R>[] = [];
  for (const m of mensajes) {
    if (m.tipo !== "text" || contexto.decididas.has(m.id)) continue;
    const lectura = leerNovedad(m.texto, { esRespuesta: Boolean(m.respondeA) });
    if (!lectura) continue;
    let unidadId: string | null = null;
    let por: NovedadPendiente<R>["por"] = null;
    if (m.respondeA) {
      const p = unidadPorRespuesta(m.respondeA, contexto.lotes, contexto.fotosCargadas, contexto.novedadesAplicadas);
      if (p && elegibles.has(p)) [unidadId, por] = [p, "respuesta"];
    }
    if (!unidadId) {
      const p = unidadPorNombre(m.texto!, contexto.unidades, lectura.estado);
      if (p) [unidadId, por] = [p, "nombre"];
    }
    salida.push({
      id: m.id,
      remitente: m.remitente,
      recibidoEn: m.enviadoEn,
      texto: m.texto!.trim(),
      estado: lectura.estado,
      precio: lectura.precio,
      unidadId,
      por,
    });
  }
  return salida.sort((a, b) => b.recibidoEn.localeCompare(a.recibidoEn));
}

// ─── Lo que llega de la pantalla ─────────────────────────────────────────────

export const decisionDeNovedadSchema = z
  .discriminatedUnion("destino", [
    z.strictObject({
      destino: z.literal("aplicada"),
      mensaje_id: z.string().uuid(),
      producto_id: z.string().uuid(),
      estado: z.enum(ESTADOS_DE_NOVEDAD).nullable(),
      precio: z
        .strictObject({
          cents: z.number().int().positive().max(PRECIO_MAXIMO * 100),
          moneda: z.enum(MONEDAS_DEL_VEHICULO),
        })
        .nullable(),
    }),
    z.strictObject({
      destino: z.literal("ignorada"),
      mensaje_id: z.string().uuid(),
    }),
  ])
  .superRefine((d, ctx) => {
    if (d.destino === "aplicada" && d.estado === null && d.precio === null) {
      ctx.addIssue({ code: "custom", message: "Nada para aplicar.", path: ["estado"] });
    }
  });

export type DecisionDeNovedad = z.infer<typeof decisionDeNovedadSchema>;
