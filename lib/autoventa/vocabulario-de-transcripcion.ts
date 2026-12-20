/**
 * EL VOCABULARIO QUE AYUDA A TRANSCRIBIR LOS AUDIOS — fork AutoVenta.
 *
 * Whisper (Groq, OpenAI, OpenRouter) escribe mal los nombres de modelos de
 * autos, porque no son palabras comunes en español. Medido en el VPS de una
 * agencia (20/12/2026): un audio que decía "Toyota Hilux" volvió como
 * "Toyota E-Boost", y el agente buscó en el stock una unidad que no existe.
 *
 * La API de transcripción acepta un `prompt`: un texto corto con palabras que
 * conviene esperar. Este módulo lo arma con las marcas y los nombres de las
 * unidades activas del catálogo de la organización, así nadie mantiene una
 * lista a mano y el vocabulario sigue al stock.
 *
 * Límites:
 * - Groq acepta hasta 224 tokens de prompt. El texto se corta en
 *   `TETO_DEL_VOCABULARIO` caracteres, siempre entre una unidad y otra.
 * - Los años se sacan del nombre: no ayudan a reconocer el modelo y gastan lugar.
 * - Leer el catálogo nunca frena la transcripción: la lectura tiene un tope de
 *   `TOPE_DE_LECTURA_MS`, y quien llama trata el error y sigue sin vocabulario.
 *   supabase-js no tiene timeout propio, y un audio esperando una consulta
 *   colgada es un cliente sin respuesta.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/** ≈ 150 tokens en español: queda debajo de los 224 que acepta Groq. */
export const TETO_DEL_VOCABULARIO = 600;

/** Unidades leídas del catálogo; las más recientes primero. */
const UNIDADES_LEIDAS = 200;

const PREFIJO = "Consultas por autos: ";

/** Tope de la lectura del catálogo: después de esto se transcribe sin vocabulario. */
export const TOPE_DE_LECTURA_MS = 2000;

export interface UnidadDelCatalogo {
  nome: string | null;
  marca: string | null;
}

function limpiar(texto: string | null): string {
  return (texto ?? "").replace(/\s+/g, " ").trim();
}

/** "Volkswagen Amarok V6 Comfortline 2019" → "Volkswagen Amarok V6 Comfortline". */
function sinAnio(texto: string): string {
  return texto
    .replace(/(?<![\p{L}\p{N}])(?:19|20)\d{2}(?![\p{L}\p{N}])/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * El texto del `prompt`, o cadena vacía cuando el catálogo no tiene nada útil.
 * Puro: mismo catálogo, mismo texto.
 */
export function vocabularioDelCatalogo(unidades: ReadonlyArray<UnidadDelCatalogo>): string {
  const vistos = new Set<string>();
  const items: string[] = [];
  let largo = PREFIJO.length;

  for (const u of unidades) {
    const nombre = sinAnio(limpiar(u.nome));
    const marca = limpiar(u.marca);
    const item =
      marca && !nombre.toLowerCase().includes(marca.toLowerCase()) ? `${marca} ${nombre}`.trim() : nombre;
    if (item === "") continue;
    const clave = item.toLowerCase();
    if (vistos.has(clave)) continue;
    // ", " entre unidades y "." al final.
    const costo = item.length + (items.length === 0 ? 0 : 2);
    if (largo + costo + 1 > TETO_DEL_VOCABULARIO) break;
    vistos.add(clave);
    items.push(item);
    largo += costo;
  }

  return items.length === 0 ? "" : `${PREFIJO}${items.join(", ")}.`;
}

/**
 * Lee las unidades activas de la organización y arma el vocabulario. El
 * cliente es el de service role del worker, por eso el filtro por
 * `organization_id` va explícito.
 */
export async function leerVocabularioDeTranscripcion(
  supabase: SupabaseClient,
  organizationId: string,
  topeMs: number = TOPE_DE_LECTURA_MS,
): Promise<string> {
  const lectura = (async () => {
    const { data, error } = await supabase
      .from("catalog_products")
      .select("nome, marca")
      .eq("organization_id", organizationId)
      .eq("ativo", true)
      .order("updated_at", { ascending: false })
      .limit(UNIDADES_LEIDAS);
    if (error) throw new Error(error.message);
    return vocabularioDelCatalogo((data ?? []) as UnidadDelCatalogo[]);
  })();
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error(`la lectura del stock pasó de ${topeMs} ms`)), topeMs);
  });
  try {
    return await Promise.race([lectura, tope]);
  } finally {
    clearTimeout(reloj);
  }
}
