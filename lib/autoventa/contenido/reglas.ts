/**
 * Las reglas del calendario de contenido (fork AutoVenta, F3, migración 9913).
 *
 * Todo lo que se decide sin IA: qué semana es, qué día y a qué hora va cada
 * publicación, en qué formato y sobre qué pilar, y qué se le controla al texto.
 * Es puro: lo usan el servidor, la pantalla y los tests.
 */
import { z } from "zod";

import type { FORMATOS, Ficha } from "@/lib/autoventa/ficha";
import { diaAnterior, diaNoFuso, diaSeguinte, horaNoFuso, instanteDaHoraMarcada } from "@/lib/operacao/regras";

export type Formato = (typeof FORMATOS)[number];
export const ESTADOS = ["borrador", "aprobada", "programada", "publicada", "descartada"] as const;
export type EstadoDePublicacion = (typeof ESTADOS)[number];

/**
 * Una publicación por llamada: el tope de salida es de 4096 tokens y un modelo
 * que razona gasta más de la mitad antes de escribir. De a 3 llegaban cortadas.
 */
export const POR_TANDA = 1;
/** Cuántas se escriben a la vez. Las de la oleada siguiente ya ven los ganchos de esta. */
export const POR_OLEADA = 7;
/** Cuántas veces se puede pedir otra versión de una misma publicación. */
export const MAX_VERSIONES = 10;
/** Pasado este tiempo, una generación que no terminó se puede volver a pedir. */
export const MINUTOS_DE_GENERACION = 10;

const texto = (max: number) => z.string().trim().min(1).max(max);
export const esquemaGrabacion = z.object({ plano: texto(600), lugar: texto(300), que_mostrar: texto(800) });
export type Grabacion = z.infer<typeof esquemaGrabacion>;
export const esquemaTextos = z.object({
  gancho: texto(300),
  guion: texto(5000),
  copy: texto(2200),
  grabacion: esquemaGrabacion,
});
export type Textos = z.infer<typeof esquemaTextos>;

export type Unidad = {
  id: string;
  nombre: string;
  condicion: string | null;
  anio: number | null;
  kilometros: number | null;
  combustible: string | null;
  transmision: string | null;
  color: string | null;
  precio_cents: number;
  moneda: string;
  /** "entrega": el monto es lo que se paga al llevarlo, no el precio total (migración 9914). */
  tipo_de_precio?: string;
};

// ─── La semana ───────────────────────────────────────────────────────────────

/** El lunes de la semana de `dia`. */
export function lunesDe(dia: string): string {
  let d = dia;
  while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 1) d = diaAnterior(d);
  return d;
}

export function sumarDias(dia: string, n: number): string {
  let d = dia;
  for (let i = 0; i < n; i++) d = diaSeguinte(d);
  return d;
}

/** La semana en curso y la que viene, en el huso de la agencia. */
export function semanasDe(ahora: Date, huso: string): { actual: string; proxima: string } {
  const actual = lunesDe(diaNoFuso(ahora, huso));
  return { actual, proxima: sumarDias(actual, 7) };
}

/** El cron genera solo el domingo desde las 17, en la hora de la agencia. */
export function esMomentoDelCron(ahora: Date, huso: string): boolean {
  const dia = new Date(`${diaNoFuso(ahora, huso)}T00:00:00Z`).getUTCDay();
  return dia === 0 && horaNoFuso(ahora, huso) >= 17;
}

// ─── El reparto ──────────────────────────────────────────────────────────────

export type Lugar = { n: number; prevista_para: string; formato: Formato; pilar: string };

const HORAS: Record<number, number[]> = { 1: [19], 2: [12, 19], 3: [10, 13, 19] };

/** "Comparativas (40%)" pesa 40. Si a alguno le falta el porcentaje, pesan todos igual. */
export function pesosDePilares(pilares: readonly string[]): number[] {
  const pesos = pilares.map((p) => Number(/(\d{1,3})\s*%/.exec(p)?.[1] ?? 0));
  return pesos.every((p) => p > 0) ? pesos : pilares.map(() => 1);
}

/**
 * Los pilares por turno, respetando los pesos también ENTRE semanas: con 4
 * publicaciones, un pilar del 10% no entra todas las semanas, pero sale cada
 * dos o tres. `desde` es cuántas publicaciones hubo antes.
 */
export function turnoDePilares(pilares: readonly string[], desde: number, cuantos: number): string[] {
  const pesos = pesosDePilares(pilares);
  const total = pesos.reduce((a, b) => a + b, 0);
  const saldo = pesos.map(() => 0);
  const out: string[] = [];
  for (let i = 0; i < desde + cuantos; i++) {
    for (let j = 0; j < saldo.length; j++) saldo[j]! += pesos[j]!;
    const k = saldo.indexOf(Math.max(...saldo));
    saldo[k]! -= total;
    if (i >= desde) out.push(pilares[k]!);
  }
  return out;
}

/** Día, hora, formato y pilar de cada publicación de la semana. */
export function repartir(entrada: {
  semana: string;
  ahora: Date;
  huso: string;
  contenido: Ficha["contenido"];
}): Lugar[] {
  const { semana, huso, contenido } = entrada;
  const pilares = contenido.pilares ?? [];
  const formatos = contenido.formatos ?? [];
  if (pilares.length === 0 || formatos.length === 0) return [];

  // La semana en curso se arma desde mañana: nada nace con fecha pasada.
  const manana = diaSeguinte(diaNoFuso(entrada.ahora, huso));
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(semana, i)).filter((d) => d >= manana);
  const cuantas = Math.min(contenido.publicaciones_por_semana ?? 0, dias.length * 3);
  if (cuantas === 0) return [];

  const porDia = dias.map(() => 0);
  for (let i = 0; i < cuantas; i++) porDia[Math.floor(((i + 0.5) * dias.length) / cuantas)]! += 1;

  const numeroDeSemana = Math.round(Date.parse(`${semana}T00:00:00Z`) / (7 * 86_400_000));
  const antes = (numeroDeSemana % 100) * (contenido.publicaciones_por_semana ?? 0);
  const turno = turnoDePilares(pilares, antes, cuantas);
  return porDia
    .flatMap((k, d) => (HORAS[k] ?? []).map((hora) => instanteDaHoraMarcada(dias[d]!, hora, huso)))
    .map((instante, i) => ({
      n: i + 1,
      prevista_para: instante.toISOString(),
      formato: formatos[(antes + i) % formatos.length]!,
      pilar: turno[i]!,
    }));
}

// ─── El control del texto ────────────────────────────────────────────────────

const plano = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "13.600.000" → 13600000, "13,6" → 13.6, "18.000" → 18000. */
function aNumero(s: string): number {
  const limpio = s.replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", ".");
  return Number(limpio);
}

const N = String.raw`\d+(?:[.,]\d+)*`;

/** Los importes escritos en el texto, cada uno con la precisión con que se escribió. */
export function importesDe(textoLibre: string): { valor: number; precision: number; escrito: string }[] {
  const t = plano(textoLibre);
  const out: { valor: number; precision: number; escrito: string }[] = [];
  const re = new RegExp(
    String.raw`(?:(\$|usd|u\$s|us\$|ars)\s*)?(${N})\s*(millones|millon|palos|mil(?![a-z]))?\s*(?:de\s+)?(pesos|dolares|usd|u\$s)?`,
    "g",
  );
  for (const m of t.matchAll(re)) {
    const [escrito, antes, numero, escala, despues] = m;
    const esMillones = escala !== undefined && escala !== "mil";
    if (!antes && !despues && !esMillones) continue;
    const factor = esMillones ? 1_000_000 : escala === "mil" ? 1_000 : 1;
    const decimales = factor === 1 ? 0 : (/[.,](\d{1,2})$/.exec(numero!)?.[1]?.length ?? 0);
    out.push({ valor: aNumero(numero!) * factor, precision: factor / 10 ** decimales, escrito: escrito.trim() });
  }
  return out;
}

const PROMESAS = [
  /credito\s+(?:aprobado|asegurado|garantizado)/,
  /aprobacion\s+(?:inmediata|asegurada|garantizada|en el acto)/,
  /(?:te|se)\s+(?:lo\s+)?aprueban?\s+(?:seguro|siempre|en el acto|el credito)/,
  /sin\s+(?:mirar\s+(?:el\s+)?)?veraz/,
];

/** Lo que solo se puede decir de un auto si alguien lo confirmó: no está en el stock. */
const ESTADO_DEL_AUTO =
  /service\s+(?:al dia|completo|oficial)|unic[oa]\s+(?:dueno|duena|mano)|(?:papeles|documentacion)\s+(?:al dia|en regla)|sin\s+(?:choques|detalles|deudas)|(?:excelente|muy buen|impecable)\s+estado/g;

export type Problema =
  | { tipo: "palabra"; detalle: string }
  | { tipo: "importe"; detalle: string }
  | { tipo: "kilometros"; detalle: string }
  | { tipo: "porcentaje"; detalle: string }
  | { tipo: "estado"; detalle: string }
  | { tipo: "promesa"; detalle: string };

/**
 * Lo que hay que mirar antes de aprobar. Se usa dos veces: para pedirle a la IA
 * que corrija, y en la tarjeta, donde se recalcula con cada edición.
 */
export function controlarTextos(
  t: Textos,
  unidad: Pick<Unidad, "precio_cents" | "kilometros"> | null,
  palabrasNo: readonly string[] = [],
): Problema[] {
  const todo = [t.gancho, t.guion, t.copy, t.grabacion.plano, t.grabacion.lugar, t.grabacion.que_mostrar].join("\n");
  const simple = plano(todo);
  const problemas: Problema[] = [];

  for (const palabra of palabrasNo) {
    if (new RegExp(`(?<![a-z0-9])${escapar(plano(palabra))}(?![a-z0-9])`).test(simple)) {
      problemas.push({ tipo: "palabra", detalle: palabra });
    }
  }
  for (const i of importesDe(todo)) {
    const precio = unidad ? unidad.precio_cents / 100 : null;
    if (precio === null || Math.abs(i.valor - precio) > i.precision / 2) {
      problemas.push({ tipo: "importe", detalle: i.escrito });
    }
  }
  if (unidad) {
    for (const m of simple.matchAll(new RegExp(String.raw`(${N})\s*(mil\s+)?(?:km|kms|kilometros)(?![a-z])`, "g"))) {
      if (aNumero(m[1]!) * (m[2] ? 1000 : 1) !== (unidad.kilometros ?? -1)) {
        problemas.push({ tipo: "kilometros", detalle: m[0] });
      }
    }
    // Lo que quedó entre [completar: …] es un pedido, no una afirmación.
    for (const m of simple.replace(/\[completar[^\]]*\]/g, "").matchAll(ESTADO_DEL_AUTO)) {
      problemas.push({ tipo: "estado", detalle: m[0] });
    }
  }
  for (const m of simple.matchAll(new RegExp(String.raw`${N}\s*%`, "g"))) {
    problemas.push({ tipo: "porcentaje", detalle: m[0] });
  }
  for (const re of PROMESAS) {
    const m = re.exec(simple);
    if (m) problemas.push({ tipo: "promesa", detalle: m[0] });
  }
  return problemas;
}
