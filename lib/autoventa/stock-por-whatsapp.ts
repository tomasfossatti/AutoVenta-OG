/**
 * FORK AUTOVENTA — etapa 3 del stock por fotos: el grupo de WhatsApp como
 * entrada. Reglas puras, sin banco.
 *
 * La agencia manda las fotos de cada auto al grupo del stock. Las mensajes ya
 * están en `messages` (conversación del grupo) y las fotos en el Storage; lo
 * que falta es separar "qué fotos son del mismo auto". Eso es un LOTE: fotos
 * seguidas de la misma persona, con el texto que vino con ellas.
 *
 * Un lote nuevo empieza cuando:
 *   - escribe otra persona;
 *   - pasaron más de `PAUSA_ENTRE_AUTOS_MS` desde la mensagem anterior del lote;
 *   - llega un texto (o una foto con texto) y el lote ya tiene fotos Y texto:
 *     es la descripción del auto siguiente. WhatsApp pone el texto de un álbum
 *     en la primera foto, así que este corte separa dos álbumes seguidos.
 *
 * Lo que la regla no adivina, y la pantalla deja corregir: dos autos mandados
 * sin texto y sin pausa quedan en un solo lote. La persona quita las fotos que
 * sobran antes de leer (la tarjeta de la etapa 2 tiene el botón de quitar).
 *
 * Etapa 4: un texto que RESPONDE a otro mensaje, o que es una novedad
 * ("vendida la Hilux", `leerNovedad`), no entra en ningún lote. Habla de un auto
 * que ya está; pegado a las fotos siguientes, pasaría por la descripción de otro.
 */
import { z } from "zod";

import { FOTOS_POR_LECTURA } from "./carga-desde-fotos";
import { leerNovedad } from "./novedades-de-stock";

/** Más de esto entre dos mensajes del mismo lote ya es otro auto. */
export const PAUSA_ENTRE_AUTOS_MS = 5 * 60 * 1000;
/** Hasta dónde mira la tela hacia atrás. */
export const DIAS_HACIA_ATRAS = 30;
/** Mensajes leídas por consulta: alcanza para un mes de stock y corta un grupo charlatán. */
export const MENSAJES_POR_LECTURA = 400;
/** Lotes que la tarjeta muestra de una vez. */
export const LOTES_EN_PANTALLA = 20;
/** Fotos que una marca de "usado" acepta por pedido (un lote largo, con holgura). */
export const FOTOS_POR_MARCA = 30;

export type TipoDeMensaje = "image" | "text";

export interface Remitente {
  /** Lo que identifica a la persona dentro del grupo (teléfono, lid o "propio"). */
  clave: string;
  /** Nombre para mostrar; nulo cuando el WhatsApp no lo mandó. */
  nombre: string | null;
  /** La mensagem salió del número conectado (alguien de la agencia escribió desde ese teléfono). */
  propio: boolean;
}

export interface MensajeDelGrupo {
  id: string;
  tipo: TipoDeMensaje;
  texto: string | null;
  enviadoEn: string;
  remitente: Remitente;
  /** La foto ya está en el Storage (el worker la copió del WhatsApp). */
  guardada: boolean;
  /** El mensaje del grupo al que este responde ("responder en cima"), si hay. */
  respondeA?: string | null;
}

export interface Lote {
  /** El id de la primera foto: estable mientras el lote no cambie. */
  id: string;
  remitente: Remitente;
  recibidoEn: string;
  texto: string | null;
  /** Ids de las fotos, en el orden en que llegaron. */
  fotos: string[];
  /** Ids de los textos sueltos que entraron como descripción (una respuesta a ellos habla de este auto). */
  textos: string[];
  /** Fotos que el WhatsApp todavía no terminó de entregar al Storage (la tela no las puede mostrar). */
  fotosSinGuardar: string[];
}

const remitenteGuardadoSchema = z
  .object({
    name: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
    lid: z.string().nullable().optional(),
  })
  .passthrough();

/**
 * Quién escribió, desde la fila de `messages`. En grupo, el autor está en
 * `metadata.group_sender` (lo graba `lib/grupos/ingest.ts`); la mensagem que
 * sale del número conectado no lo tiene y es "propia".
 */
export function remitenteDeLaMensaje(direction: string, metadata: unknown): Remitente {
  if (direction === "outbound") return { clave: "propio", nombre: null, propio: true };
  const crudo = (metadata as { group_sender?: unknown } | null)?.group_sender;
  const leido = remitenteGuardadoSchema.safeParse(crudo);
  if (!leido.success) return { clave: "desconocido", nombre: null, propio: false };
  const { name, phone, lid } = leido.data;
  const clave = phone || lid || name || "desconocido";
  return { clave, nombre: name?.trim() || phone || null, propio: false };
}

function textoLimpio(texto: string | null): string | null {
  const t = texto?.trim();
  return t ? t : null;
}

/** Agrupa las mensajes del grupo en lotes (un auto cada uno), el más nuevo primero. */
export function agruparEnLotes(mensajes: MensajeDelGrupo[]): Lote[] {
  const ordenadas = [...mensajes].sort((a, b) =>
    a.enviadoEn === b.enviadoEn ? a.id.localeCompare(b.id) : a.enviadoEn.localeCompare(b.enviadoEn),
  );

  type Abierto = {
    remitente: Remitente;
    inicio: string;
    ultimo: number;
    textos: string[];
    idsDeTexto: string[];
    fotos: string[];
    sinGuardar: string[];
  };
  const cerrados: Abierto[] = [];
  let abierto: Abierto | null = null;

  for (const m of ordenadas) {
    const cuando = Date.parse(m.enviadoEn);
    if (Number.isNaN(cuando)) continue;
    const texto = textoLimpio(m.texto);
    if (m.tipo === "text" && !texto) continue;
    if (m.tipo === "text" && (m.respondeA || leerNovedad(texto, { esRespuesta: false }))) continue;

    const corta =
      !abierto ||
      abierto.remitente.clave !== m.remitente.clave ||
      cuando - abierto.ultimo > PAUSA_ENTRE_AUTOS_MS ||
      (texto !== null && abierto.textos.length > 0 && abierto.fotos.length > 0);
    if (corta) {
      if (abierto) cerrados.push(abierto);
      abierto = { remitente: m.remitente, inicio: m.enviadoEn, ultimo: cuando, textos: [], idsDeTexto: [], fotos: [], sinGuardar: [] };
    }
    const actual = abierto as Abierto;
    actual.ultimo = cuando;
    if (texto) actual.textos.push(texto);
    if (texto && m.tipo === "text") actual.idsDeTexto.push(m.id);
    if (m.tipo === "image") {
      actual.fotos.push(m.id);
      if (!m.guardada) actual.sinGuardar.push(m.id);
    }
  }
  if (abierto) cerrados.push(abierto);

  return cerrados
    .filter((l) => l.fotos.length > 0)
    .map((l) => ({
      id: l.fotos[0] as string,
      remitente: l.remitente,
      recibidoEn: l.inicio,
      texto: l.textos.length > 0 ? l.textos.join("\n") : null,
      fotos: l.fotos,
      textos: l.idsDeTexto,
      fotosSinGuardar: l.sinGuardar,
    }))
    .reverse();
}

/** Saca los lotes con alguna foto ya cargada o descartada. */
export function lotesPendientes(lotes: Lote[], usadas: ReadonlySet<string>): Lote[] {
  return lotes.filter((l) => !l.fotos.some((f) => usadas.has(f)));
}

/** Las fotos de un lote que van a la lectura y a la unidad (las primeras, hasta el tope de la etapa 2). */
export function fotosParaCargar(lote: Pick<Lote, "fotos">): string[] {
  return lote.fotos.slice(0, FOTOS_POR_LECTURA);
}

export const eleccionDelGrupoSchema = z.strictObject({
  grupo_id: z.string().uuid().nullable(),
});

export const marcaDeLoteSchema = z.discriminatedUnion("destino", [
  z.strictObject({
    destino: z.literal("cargada"),
    mensajes: z.array(z.string().uuid()).min(1).max(FOTOS_POR_MARCA),
    producto_id: z.string().uuid(),
  }),
  z.strictObject({
    destino: z.literal("descartada"),
    mensajes: z.array(z.string().uuid()).min(1).max(FOTOS_POR_MARCA),
  }),
]);

export type MarcaDeLote = z.infer<typeof marcaDeLoteSchema>;
