/**
 * LAS CUOTAS SALEN DE UNA COTIZACIÓN (fork AutoVenta).
 *
 * El cotizador entrega el mensaje armado y el modelo lo tiene que mandar tal
 * cual. Al copiarlo puede cambiar un dígito, redondear, cruzar un plazo con la
 * cuota de otro o contestar de memoria: el mismo problema que ya se midió con
 * los kilómetros (`kilometros-del-stock.ts`). Una cuota equivocada es una oferta
 * que la agencia no puede cumplir, así que se compara acá, antes de enviar.
 *
 * Qué frena:
 *   - una cuota que no está en una cotización vigente de ese cliente;
 *   - una cuota que existe, dicha con otro plazo o con otro monto financiado;
 *   - cualquier tasa (TNA, TEA, CFT, interés): el cotizador no las entrega;
 *   - una lista de cuotas sin la línea que dice que están sujetas a aprobación, o
 *     un valor inventado de prueba sin su marca. Medido: el modelo las borra;
 *   - un pedido de autorización o de DNI escrito con otras palabras: solo vale el
 *     texto fijo (`precalificacion/consentimiento.ts`).
 *
 * Qué deja pasar:
 *   - montos que no se presentan como cuota y que el sistema conoce: precio del
 *     stock, monto cotizado, máximo financiable, tasación;
 *   - lo que se financia, la entrega o el saldo ("financiando $20.000.000");
 *   - números que dijo el cliente, mientras no se presenten como una cuota.
 *
 * Solo se arma donde el cotizador está en uso. Si la lectura falla ahí, el
 * mensaje con cuotas no sale: al revés que con los kilómetros, acá es plata.
 *
 * La regla es pura. La lectura está al final y la usan el envío real
 * (`guardrails/before-send.ts`) y la prueba del agente (`agent/preview.ts`).
 */
import type { Queryable } from "@/lib/agent-engine/queue/queue";

import { SUJETAS_A_APROBACION } from "./cotizador/cotizar";
import { AVISO_DE_PRUEBA, modoDelCotizador } from "./cotizador/simulado";
import { pideAutorizacion, llevaTextoFijo } from "./precalificacion/consentimiento";

/** Después de esto la cuota se cotiza de nuevo: la financiera cambia sus valores sin aviso. */
export const HORAS_DE_VIGENCIA = 48;

/** Una cotización en pesos enteros. `cuotas` vacío = el cliente pidió más que el máximo. */
export interface CotizacionConocida {
  monto: number;
  maximo: number;
  cuotas: readonly { plazo: number; cuotas: readonly number[] }[];
}

export interface CuotasConocidas {
  cotizaciones: readonly CotizacionConocida[];
  /** Precios del stock y tasaciones: montos ciertos que no son cuotas. */
  otrosMontos: ReadonlySet<number>;
  delCliente: ReadonlySet<number>;
  /** Los valores son de la fuente simulada: cada mensaje con cuotas tiene que decirlo. */
  dePrueba?: boolean;
}

/** Lo que se usa cuando la lectura falla: ninguna cuota tiene respaldo. */
export const SIN_COTIZACIONES: CuotasConocidas = { cotizaciones: [], otrosMontos: new Set(), delCliente: new Set() };

export type VereditoDeCuotas = { pass: true } | { pass: false; reason: string };

/** Minúsculas y sin acentos, con el MISMO largo: las posiciones valen en los dos textos. */
function normalizar(texto: string): string {
  return [...texto]
    .map((c) => {
      const base = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      return base.length === c.length ? base : c;
    })
    .join("");
}

const MILLONES = String.raw`(?:millon(?:es)?|palos?|mm?)\b`;
const MILES = String.raw`(?:mil|lucas?|k)\b`;
const MONTO = new RegExp(
  [
    // "$1,65 millones", "1.6 palos", "850 mil", "850 lucas"
    String.raw`(?<![\d.,])(?:\$\s*)?(\d{1,4}(?:[.,]\d{1,3})?)\s*(?:${MILLONES}|${MILES})(?:\s+(\d{1,3})(?:\s*mil)?(?![\d.,]*\d))?`,
    // "$ 1.653.808", "$1653808", "ars 950.000", "usd 500"
    String.raw`(?:\$|\bars|\busd|\bpesos)\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:,\d{1,2})?(?!\d)`,
    // "1.653.808", "950.000", "1653808", con o sin "pesos"
    String.raw`(?<![\d.,+-])(\d{1,3}(?:[.,]\d{3})+|\d{6,9})(?:,\d{1,2})?(?![\d]|[.,]\d|\s*(?:kms?|kilometros)\b)`,
    // "un millón y medio", "medio palo"
    String.raw`\b(?:un|dos|tres|cuatro|cinco|medio)\s+(?:millon(?:es)?|palos?)\b`,
  ].join("|"),
  "g",
);
const MINIMO = 1_000;

const PLAZO = /(?<![\d.,$])(\d{1,2})\s*(?:meses|mensualidades|cuotas?|pagos)\b|\b(?:a|en)\s+(\d)\s+anos\b/g;
/** Palabras que dicen de qué es el monto que sigue. */
const CLAVES = new RegExp(
  [
    String.raw`(?<cuota>\bcuotas?\b|\bmensual(?:es|idad(?:es)?)?\b|\bpor mes\b|(?<![\d.,$])\d{1,2}\s*(?:meses|pagos)\b)`,
    String.raw`(?<otro>\bfinanci(?:ar|ando|as|amos|es|ado|e|arias?)\b|\bentregas?(?:r|ndo)?\b|\banticipo\b|\bsaldo\b|\bdiferencia\b|\bresto\b|\bmaximo\b|\btope\b|\bhasta\b|\bsenas?\b|\busado\b|\bprecio\b|\bdni\b|\bcapital\b)`,
  ].join("|"),
  "g",
);
const CUOTA_JUSTO_ANTES =
  /(?:\bcuotas?(?:\s+(?:fijas?|iniciales?|mensuales?|estimadas?|aproximadas?|promedio|mas o menos))*(?:\s+(?:te|le|les|se|quedan?|quedarian?|son|es|seria|serian|salen?|saldrian?|rondan?|arrancan?|empiezan?|van?|estan?|pagas|pagarias|desde|en|de|a|unos|unas|por|aprox))*|(?<![\d.,$])\d{1,2}\s*(?:meses|cuotas|pagos)(?:\s+(?:te|le|se|quedan?|quedarian?|son|es|seria|serian|salen?|pagas|pagarias|fijas?|desde|de|en|a|unos|unas|por))*)\s*[:=x*(-]*\s*\$?\s*$/;
const CUOTA_JUSTO_DESPUES =
  /^\s*(?:pesos|ars)?\s*(?:,\s*)?(?:\(?\s*)?(?:por mes|al mes|x mes|cada mes|\/\s*mes|mensual(?:es)?\b|(?:la|cada|de|es la|seria la)\s+cuota|cada una|c\/u)/;
const TASA =
  /\d+(?:[.,]\d+)?\s*(?:%|por ciento)[^\n]{0,40}\b(?:tna|tea|cft|cftea|tasa|interes(?:es)?|anual)\b|\b(?:tna|tea|cft|cftea|tasa|interes(?:es)?)\b[^\n]{0,40}?\d+(?:[.,]\d+)?\s*(?:%|por ciento)|\btna\s*(?:de|:)?\s*\d/;

interface Monto {
  /** `NaN` cuando está escrito con palabras: nunca coincide con una cotización. */
  valor: number;
  pos: number;
  fin: number;
}

function montos(texto: string): Monto[] {
  return [...texto.matchAll(MONTO)]
    .map((m) => {
      const pos = m.index;
      const fin = pos + m[0].length;
      if (m[1] !== undefined) {
        const enMillones = new RegExp(String.raw`^\s*${MILLONES}`).test(m[0].replace(/^[$\s]*[\d.,]+/, ""));
        const base = Number(m[1].replace(",", ".")) * (enMillones ? 1_000_000 : 1_000);
        return { valor: Math.round(base + (enMillones && m[2] ? Number(m[2]) * 1_000 : 0)), pos, fin };
      }
      const cifra = m[3] ?? m[4];
      return { valor: cifra ? Number(cifra.replace(/\D/g, "")) : Number.NaN, pos, fin };
    })
    // Sin signo de moneda, un número chico es un año, una hora o un dominio.
    .filter((m) => !(m.valor < MINIMO) || /^(?:\$|[a-z])/.test(texto.slice(m.pos)));
}

/** `explicita`: se presenta como cuota. `dudosa`: aparece hablando de cuotas. `ajena`: es otra cosa. */
type Clase = "explicita" | "dudosa" | "ajena";

interface MontoLeido extends Monto {
  clase: Clase;
  plazo: number | null;
}

const enMeses = (m: RegExpMatchArray) => (m[1] !== undefined ? Number(m[1]) : Number(m[2]) * 12);

function leerMontos(texto: string): MontoLeido[] {
  const claves = [...texto.matchAll(CLAVES)].map((m) => ({ pos: m.index, esCuota: m.groups?.cuota !== undefined }));
  const plazos = [...texto.matchAll(PLAZO)].map((m) => ({ pos: m.index, meses: enMeses(m) }));
  const salida: MontoLeido[] = [];
  for (const m of montos(texto)) {
    const inicioDeLinea = texto.lastIndexOf("\n", m.pos - 1) + 1;
    const antes = texto.slice(inicioDeLinea, m.pos);
    const despues = texto.slice(m.fin).split("\n")[0]!;
    const previo = salida.at(-1);

    // "de $1.653.808 a $1.787.937": el segundo es lo mismo que el primero.
    if (previo && /^\s*(?:pesos\s*)?(?:a|y|o|-|hasta)\s*$/.test(texto.slice(previo.fin, m.pos)) && !CUOTA_JUSTO_DESPUES.test(despues)) {
      salida.push({ ...m, clase: previo.clase, plazo: previo.plazo });
      continue;
    }

    const pegado = /^\s*(?:pesos\s*)?(?:cada una\s*)?(?:en|a|por|x)?\s*(?:las\s+)?(?:(\d{1,2})\s*(?:meses|cuotas|pagos)|(\d)\s+anos)\b/.exec(despues);
    const anterior = plazos.filter((p) => p.pos >= inicioDeLinea && p.pos < m.pos).at(-1)?.meses ?? null;
    const plazo = pegado ? enMeses(pegado) : anterior;

    let clase: Clase;
    if (CUOTA_JUSTO_ANTES.test(antes) || CUOTA_JUSTO_DESPUES.test(despues)) clase = "explicita";
    else {
      const clave = claves.filter((c) => c.pos < m.pos).at(-1);
      const sigueCuota = /^[^\n.;]{0,20}\b(?:cuotas?|meses|mensual)/.test(despues);
      clase = clave ? (clave.esCuota ? "dudosa" : "ajena") : sigueCuota ? "dudosa" : "ajena";
    }
    salida.push({ ...m, clase, plazo });
  }
  return salida;
}

/** ¿Hay algo para comparar? Un mensaje sin cuotas ni tasas no paga la consulta. */
export function citaCuotas(cuerpo: string): boolean {
  const texto = normalizar(cuerpo);
  return TASA.test(texto) || leerMontos(texto).some((m) => m.clase !== "ajena");
}

/**
 * ¿El mensaje lleva un texto que escribió el código del cotizador? Es igual para
 * todos a propósito, así que no cuenta como plantilla repetida (`spinning`):
 * medido, al tercer cliente se vetaba y no recibía respuesta. Solo contesta a
 * quien acaba de preguntar; el límite diario y el ritmo de envío siguen valiendo.
 */
export function esTextoDelCotizador(cuerpo: string): boolean {
  if (!modoDelCotizador()) return false;
  return llevaTextoFijo(cuerpo) || (cuerpo.includes(SUJETAS_A_APROBACION) && citaCuotas(cuerpo));
}

const pesos = (n: number): string => `$${n.toLocaleString("es-AR")}`;

const QUE_HACER =
  "No calcules, redondees ni recuerdes cuotas. Cotizá con autoventa_cotizar_cuotas y mandá el `mensaje` que devuelve " +
  "tal cual. Si no lo podés cotizar, sacá el número y pasá la conversación a un vendedor.";

export function evaluarCuotas(cuerpo: string, conocidas: CuotasConocidas | null | undefined): VereditoDeCuotas {
  if (!conocidas) return { pass: true };
  if (pideAutorizacion(cuerpo) && !llevaTextoFijo(cuerpo)) {
    return {
      pass: false,
      reason:
        "La autorización y el DNI se piden solo con el texto fijo. Usá autoventa_precalificar y mandá el `mensaje` que " +
        "devuelve, letra por letra y completo. Con otras palabras la autorización no vale.",
    };
  }
  const texto = normalizar(cuerpo);
  if (TASA.test(texto)) {
    return { pass: false, reason: `El mensaje informa una tasa, y las tasas no se informan por acá. Sacala. ${QUE_HACER}` };
  }

  const leidos = leerMontos(texto);
  // Si el mensaje nombra cuánto se financia, valen solo las cuotas de ese monto.
  const citadas = conocidas.cotizaciones.filter((c) => leidos.some((m) => m.clase !== "explicita" && m.valor === c.monto));
  const validas = citadas.length > 0 ? citadas : conocidas.cotizaciones;
  const plazosDe = (valor: number) =>
    validas.flatMap((c) => c.cuotas.filter((p) => p.cuotas.includes(valor)).map((p) => p.plazo));
  const otros = new Set([
    ...conocidas.otrosMontos,
    ...conocidas.delCliente,
    ...conocidas.cotizaciones.flatMap((c) => [c.monto, c.maximo]),
  ]);

  const malos = leidos.filter((m) => {
    if (m.clase === "ajena") return false;
    const plazos = plazosDe(m.valor);
    if (plazos.length > 0) return m.plazo !== null && !plazos.includes(m.plazo);
    return m.clase === "explicita" || !otros.has(m.valor);
  });
  if (malos.length === 0) {
    const plazos = new Set(leidos.filter((m) => m.clase !== "ajena" && plazosDe(m.valor).length > 0).map((m) => m.plazo));
    const falta = [
      ...(conocidas.dePrueba && plazos.size > 0 && !cuerpo.includes(AVISO_DE_PRUEBA) ? [AVISO_DE_PRUEBA] : []),
      ...(plazos.size > 1 && !/\bsujet[oa]s? a (?:la )?aprobacion\b/.test(texto) ? [SUJETAS_A_APROBACION] : []),
    ];
    if (falta.length === 0) return { pass: true };
    return { pass: false, reason: `Al mensaje de las cuotas le falta: "${falta.join('" y "')}". Mandá completo, sin sacar ninguna línea, el \`mensaje\` que devolvió autoventa_cotizar_cuotas.` };
  }

  const dichos = [
    ...new Set(malos.map((m) => `${Number.isNaN(m.valor) ? "un monto en palabras" : pesos(m.valor)}${m.plazo ? ` en ${m.plazo} meses` : ""}`)),
  ];
  return {
    pass: false,
    reason: `Estas cuotas no están en una cotización vigente de este cliente: ${dichos.join(", ")}. ${QUE_HACER}`,
  };
}

/** Todo número que escribió el cliente, leído también como miles. */
export function montosDelCliente(textos: readonly string[]): Set<number> {
  return new Set(textos.flatMap((t) => montos(normalizar(t)).map((m) => m.valor)).filter((n) => !Number.isNaN(n)));
}

/**
 * Lo que hace falta para juzgar UN mensaje. `null` = no hay nada que comparar:
 * el mensaje no habla de cuotas o la agencia no usa el cotizador.
 */
export async function leerCuotasConocidas(
  db: Queryable,
  organizationId: string,
  contactId: string | null,
  cuerpo: string,
): Promise<CuotasConocidas | null> {
  const fuente = modoDelCotizador();
  if (!fuente || !(citaCuotas(cuerpo) || pideAutorizacion(cuerpo))) return null;
  if (fuente === "decreditos") {
    const { rows } = await db.query<{ activa: boolean }>(
      "select activa from autoventa_financieras where organization_id = $1 and activa",
      [organizationId],
    );
    if (rows.length === 0) return null;
  }
  const [cotizaciones, montosCiertos, mensajes] = await Promise.all([
    db.query<{ monto_cents: string; maximo_cents: string; cuotas: { plazo: number; cuotas_cents: number[] }[] }>(
      `select c.monto_cents, c.maximo_cents, c.cuotas
         from autoventa_cotizaciones c
         join crm_leads l on l.id = c.lead_id and l.organization_id = c.organization_id
        where c.organization_id = $1 and l.contact_id = $2 and c.fuente = $3
          and c.created_at > now() - make_interval(hours => $4)
        order by c.created_at desc
        limit 20`,
      [organizationId, contactId, fuente, HORAS_DE_VIGENCIA],
    ),
    db.query<{ cents: string }>(
      `select p.preco_cents as cents
         from catalog_products p
        where p.organization_id = $1 and p.ativo and p.preco_cents is not null
        union
       select t.valor_cents
         from autoventa_tasaciones t
         join crm_leads l on l.id = t.lead_id and l.organization_id = t.organization_id
        where t.organization_id = $1 and l.contact_id = $2 and t.valor_cents is not null`,
      [organizationId, contactId],
    ),
    db.query<{ body: string | null }>(
      `select m.body
         from messages m
        where m.organization_id = $1 and m.contact_id = $2 and m.direction = 'inbound'
        order by m.sent_at desc
        limit 50`,
      [organizationId, contactId],
    ),
  ]);
  const aPesos = (cents: string | number) => Math.round(Number(cents) / 100);
  return {
    cotizaciones: cotizaciones.rows.map((c) => ({
      monto: aPesos(c.monto_cents),
      maximo: aPesos(c.maximo_cents),
      cuotas: c.cuotas.map((p) => ({ plazo: p.plazo, cuotas: p.cuotas_cents.map(aPesos) })),
    })),
    otrosMontos: new Set(montosCiertos.rows.map((r) => aPesos(r.cents))),
    dePrueba: fuente === "simulado",
    delCliente: montosDelCliente(mensajes.rows.map((r) => r.body ?? "")),
  };
}
