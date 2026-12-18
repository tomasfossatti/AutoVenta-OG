/**
 * CARGA DESDE FOTOS — fork AutoVenta, etapa 2 del stock por fotos.
 *
 * La agencia recibe el stock como fotos (muchas veces con el precio y los km
 * escritos encima, o en el texto del mensaje). Esta pieza convierte esas fotos
 * en un BORRADOR de unidad: la IA propone, la persona revisa en la pantalla de
 * Catálogo y recién al confirmar se crea la unidad con las rutas de siempre
 * (`POST /api/v1/products` y `POST /api/v1/products/[id]/fotos`).
 *
 * Nada de lo que el modelo devuelve se guarda sin pasar por la persona: el
 * modelo lee mal un 8 por un 3 y el agente después le responde ese precio a un
 * cliente. Por eso este módulo solo limpia y normaliza; quien decide es la
 * pantalla.
 *
 * Es puro (sin red ni banco), para que la régua de normalización se pruebe
 * sola: `lib/autoventa/carga-desde-fotos.test.ts`.
 */
import { z } from "zod";

import {
  COMBUSTIBLES,
  CONDICIONES,
  TRANSMISIONES,
  type Combustible,
  type Condicion,
  type MonedaDelVehiculo,
  type Transmision,
} from "@/lib/catalogo/vehiculo";

/** El id del punto de IA en `lib/ai/pontos/registro.ts`. */
export const PONTO_FICHA_DESDE_FOTOS = "autoventa_ficha_desde_fotos";

/** Las mismas 5 fotos por unidad que acepta el catálogo (`MAXIMO_DE_FOTOS`). */
export const FOTOS_POR_LECTURA = 5;

/** El texto que vino con las fotos (el mensaje del grupo, por ejemplo). */
export const TEXTO_MAXIMO = 2_000;

/**
 * Lo que el modelo devuelve, por la herramienta `proponer_unidad`. Todo es
 * opcional y laxo a propósito: un modelo que manda `"80.000 km"` en vez de
 * `80000` no puede tirar la lectura entera. La limpieza vive en
 * `borradorDeLaLectura`, que es quien sabe qué es válido.
 */
const textoLaxo = z.union([z.string(), z.number()]).nullable().optional();

export const lecturaDelModeloSchema = z.object({
  marca: textoLaxo,
  modelo: textoLaxo,
  version: textoLaxo,
  anio: textoLaxo,
  kilometros: textoLaxo,
  combustible: textoLaxo,
  transmision: textoLaxo,
  color: textoLaxo,
  condicion: textoLaxo,
  precio: textoLaxo,
  moneda: textoLaxo,
  descripcion: textoLaxo,
  varios_vehiculos: z.boolean().nullable().optional(),
});
export type LecturaDelModelo = z.infer<typeof lecturaDelModeloSchema>;

/** Los campos que la pantalla marca como "la IA no lo encontró". */
export const CAMPOS_DEL_BORRADOR = [
  "marca",
  "modelo",
  "anio",
  "kilometros",
  "precio",
  "combustible",
  "transmision",
  "color",
] as const;
export type CampoDelBorrador = (typeof CAMPOS_DEL_BORRADOR)[number];

/**
 * El borrador listo para la pantalla. Los textos van como la pantalla los
 * edita (strings), y los números del precio y los km ya vienen en el formato
 * que el formulario del catálogo acepta (`precoParaCentavos`, `lerInteiro`).
 */
export interface BorradorDeUnidad {
  nombre: string;
  marca: string;
  precio: string;
  moneda: MonedaDelVehiculo;
  descripcion: string;
  ficha: {
    condicion: Condicion;
    modelo: string;
    version: string;
    anio: string;
    kilometros: string;
    combustible: Combustible | "";
    transmision: Transmision | "";
    color: string;
  };
  /** Lo que la IA no pudo leer: la pantalla lo señala para completar a mano. */
  faltantes: CampoDelBorrador[];
  /** Las fotos parecen de más de un auto: la pantalla avisa. */
  variosVehiculos: boolean;
}

function texto(valor: unknown, max: number): string {
  if (typeof valor === "number" && Number.isFinite(valor)) return String(valor).slice(0, max);
  if (typeof valor !== "string") return "";
  const limpo = valor.replace(/\s+/g, " ").trim();
  // "null", "-", "N/A" y parecidos son el modelo diciendo que no sabe.
  if (/^(null|none|n\/?a|-+|desconocido|no (se )?(sabe|indica|visible))$/i.test(limpo)) return "";
  return limpo.slice(0, max);
}

/** Primera letra en mayúscula sin tocar siglas ("SRV", "GNC") ni el resto. */
function capitalizar(valor: string): string {
  return valor.replace(/(^|\s)([a-záéíóúñ])/g, (_m, espacio: string, letra: string) => espacio + letra.toUpperCase());
}

function sinAcentos(valor: string): string {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Solo los dígitos de un número escrito como venga ("80.000 km" → 80000). */
function entero(valor: unknown): number | null {
  if (typeof valor === "number") return Number.isFinite(valor) && valor >= 0 ? Math.round(valor) : null;
  if (typeof valor !== "string") return null;
  const t = valor.trim().toLowerCase();
  // "80 mil" y "80k" son la forma de escribir km en un aviso.
  const mil = /^(\d+(?:[.,]\d+)?)\s*(mil|k)\b/.exec(t);
  if (mil) return Math.round(Number(mil[1]!.replace(",", ".")) * 1000);
  const digitos = t.replace(/[.\s]/g, "").replace(/,\d{1,2}$/, "").replace(/[^\d]/g, "");
  return digitos === "" ? null : Number(digitos);
}

export function anioDeLaLectura(valor: unknown, ahora = new Date()): string {
  const n = entero(valor);
  if (n === null) return "";
  // Un 0 km puede ser modelo del año siguiente; más allá, es lectura equivocada.
  return n >= 1950 && n <= ahora.getFullYear() + 1 ? String(n) : "";
}

export function kilometrosDeLaLectura(valor: unknown): string {
  const n = entero(valor);
  return n !== null && n <= 2_000_000 ? String(n) : "";
}

export function combustibleDeLaLectura(valor: unknown): Combustible | "" {
  const t = sinAcentos(texto(valor, 40));
  if (t === "") return "";
  if (/nafta|gasolina|naftero/.test(t)) return "nafta";
  if (/diesel|gasoil|tdi|hdi|crdi/.test(t)) return "diesel";
  if (/gnc|gas natural/.test(t)) return "gnc";
  if (/hibrid/.test(t)) return "hibrido";
  if (/electric/.test(t)) return "electrico";
  return (COMBUSTIBLES as readonly string[]).includes(t) ? (t as Combustible) : "";
}

export function transmisionDeLaLectura(valor: unknown): Transmision | "" {
  const t = sinAcentos(texto(valor, 40));
  if (t === "") return "";
  if (/autom|\bat\b|cvt|tiptronic|dsg|secuencial/.test(t)) return "automatica";
  if (/manual|\bmt\b|mecanic/.test(t)) return "manual";
  return (TRANSMISIONES as readonly string[]).includes(t) ? (t as Transmision) : "";
}

export function condicionDeLaLectura(valor: unknown, kilometros: string): Condicion {
  const t = sinAcentos(texto(valor, 20)).replace(/\s/g, "");
  if (t === "0km" || t === "nuevo" || t === "okm") return "0km";
  if ((CONDICIONES as readonly string[]).includes(t)) return t as Condicion;
  // Sin la palabra, los km deciden solo cuando son cero: es lo que un aviso de
  // 0 km dice. Cualquier otro caso es usado, que es lo que más entra a una agencia.
  return kilometros === "0" ? "0km" : "usado";
}

/**
 * La moneda escrita en el aviso. En Argentina "$" solo es pesos: los dólares
 * se escriben U$S, US$, USD o "dólares". Sin pista, pesos.
 */
export function monedaDeLaLectura(moneda: unknown, precio: unknown): MonedaDelVehiculo {
  const pistas = sinAcentos(`${texto(moneda, 20)} ${texto(precio, 40)}`);
  return /u\$s|us\$|usd|u\$d|dolar|\bu\$|\bus\b/.test(pistas) ? "USD" : "ARS";
}

/**
 * El precio como lo acepta el formulario del catálogo: entero con punto de
 * miles ("25.500"). Precio cero o ilegible vuelve vacío, para que la persona
 * lo complete: publicar una unidad en $0 es peor que no publicarla.
 */
export function precioDeLaLectura(valor: unknown): string {
  let n: number | null = null;
  if (typeof valor === "number") n = Number.isFinite(valor) && valor > 0 ? Math.round(valor) : null;
  else if (typeof valor === "string") {
    const t = valor.toLowerCase();
    // "25 mil", "25.5 mil": así se escribe en un aviso de usado.
    const mil = /(\d+(?:[.,]\d+)?)\s*mil/.exec(t);
    const millon = /(\d+(?:[.,]\d+)?)\s*(millon|millón|millones|m\b)/.exec(t);
    if (millon) n = Math.round(Number(millon[1]!.replace(",", ".")) * 1_000_000);
    else if (mil) n = Math.round(Number(mil[1]!.replace(",", ".")) * 1000);
    else n = entero(t);
  }
  if (n === null || n <= 0 || n > 9_999_999_999) return "";
  return n.toLocaleString("es-AR", { maximumFractionDigits: 0 });
}

/** "Toyota Hilux SRV 2020", sin repetir la marca si el modelo ya la trae. */
export function nombreDeLaUnidad(partes: { marca: string; modelo: string; version: string; anio: string }): string {
  const modelo = partes.marca && sinAcentos(partes.modelo).startsWith(sinAcentos(partes.marca))
    ? partes.modelo.slice(partes.marca.length).trim()
    : partes.modelo;
  return [partes.marca, modelo, partes.version, partes.anio].filter(Boolean).join(" ").slice(0, 200);
}

/** La respuesta del modelo convertida en borrador para la pantalla. */
export function borradorDeLaLectura(bruta: unknown, ahora = new Date()): BorradorDeUnidad | null {
  const leida = lecturaDelModeloSchema.safeParse(bruta);
  if (!leida.success) return null;
  const l = leida.data;

  const marca = capitalizar(texto(l.marca, 80));
  const modelo = capitalizar(texto(l.modelo, 80));
  const version = texto(l.version, 80);
  const anio = anioDeLaLectura(l.anio, ahora);
  const kilometros = kilometrosDeLaLectura(l.kilometros);
  const precio = precioDeLaLectura(l.precio);
  const ficha: BorradorDeUnidad["ficha"] = {
    condicion: condicionDeLaLectura(l.condicion, kilometros),
    modelo,
    version,
    anio,
    kilometros,
    combustible: combustibleDeLaLectura(l.combustible),
    transmision: transmisionDeLaLectura(l.transmision),
    color: capitalizar(texto(l.color, 40)),
  };
  // Un 0 km sin km escritos tiene 0 km: no es un dato faltante.
  if (ficha.condicion === "0km" && ficha.kilometros === "") ficha.kilometros = "0";

  const valores: Record<CampoDelBorrador, string> = {
    marca,
    modelo,
    anio,
    kilometros: ficha.kilometros,
    precio,
    combustible: ficha.combustible,
    transmision: ficha.transmision,
    color: ficha.color,
  };
  return {
    nombre: nombreDeLaUnidad({ marca, modelo, version, anio }),
    marca,
    precio,
    moneda: monedaDeLaLectura(l.moneda, l.precio),
    descripcion: texto(l.descripcion, 600),
    ficha,
    faltantes: CAMPOS_DEL_BORRADOR.filter((c) => valores[c] === ""),
    variosVehiculos: l.varios_vehiculos === true,
  };
}

/**
 * Un código para la unidad nueva, que el catálogo exige y la persona puede
 * cambiar: marca, modelo y año en mayúsculas, más un sufijo para que dos
 * unidades iguales no choquen ("HILUX-2020-7K3Q").
 */
export function codigoSugerido(b: Pick<BorradorDeUnidad, "marca" | "ficha">, sufijo: string): string {
  const base = [b.ficha.modelo || b.marca, b.ficha.anio]
    .filter(Boolean)
    .join("-")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return [base || "UNIDAD", sufijo.toUpperCase()].join("-");
}

/**
 * Lo que se le pide al modelo. En español, porque los avisos están en
 * español, y con la regla de oro escrita: no inventar. Un campo vacío la
 * persona lo completa; un campo inventado lo publica sin darse cuenta.
 */
export function instruccionesDeLectura(): string {
  return [
    "Sos el asistente de carga de stock de una agencia de autos de Argentina.",
    "Te llegan entre 1 y 5 fotos de UN vehículo (a veces con el precio, los km o el año escritos encima) y, a veces, el texto del mensaje con el que llegaron.",
    "Llamá SIEMPRE a la herramienta proponer_unidad con lo que se ve o se lee.",
    "Reglas:",
    "- No inventes. Si un dato no está escrito ni se ve con claridad, dejalo vacío. El año y los km casi nunca se deducen de la foto: solo si están escritos.",
    "- La marca y el modelo sí podés reconocerlos por el auto (logo, forma, inscripciones).",
    "- precio: el número tal como está escrito; moneda: USD si dice U$S, US$, USD o dólares; ARS si dice $ o pesos.",
    "- combustible: nafta, diesel, gnc, hibrido o electrico. transmision: manual o automatica. condicion: 0km o usado.",
    "- descripcion: hasta tres frases con el equipamiento o el estado que se lee o se ve (cuero, techo, llantas, único dueño, service oficial). Nada de frases de venta inventadas.",
    "- Si las fotos muestran autos distintos, varios_vehiculos = true y completá solo el que más aparece.",
    "- No copies patentes, nombres ni teléfonos de personas.",
  ].join("\n");
}
