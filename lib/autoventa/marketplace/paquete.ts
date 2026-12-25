/**
 * El paquete de una unidad para Facebook Marketplace (fork AutoVenta).
 *
 * Arma cada dato del formulario con las palabras que usa Facebook, dice qué
 * falta y escribe la descripción con una plantilla, sin IA. Un dato que la ficha
 * no tiene sale como faltante: nunca se completa solo.
 *
 * Los textos son en español porque van tal cual a Facebook. Es puro.
 */
import { precoSemCentavosZerados } from "@/lib/autoventa/catalogo-web";
import { controlarTextos, type Problema } from "@/lib/autoventa/contenido/reglas";
import type { Carroceria, Combustible, FichaGuardada, Transmision } from "@/lib/catalogo/vehiculo";

export interface UnidadDelStock {
  id: string;
  nombre: string;
  descripcion: string | null;
  marca: string | null;
  precio_cents: number;
  moneda: string;
  /** Caminos en el Storage, en el orden de la pantalla. */
  fotos: string[];
  ficha: Pick<
    FichaGuardada,
    | "condicion"
    | "modelo"
    | "version"
    | "anio"
    | "kilometros"
    | "combustible"
    | "transmision"
    | "color"
    | "carroceria"
    | "tipo_de_precio"
  >;
}

export interface DatosDeLaAgencia {
  ubicacion: string | null;
  /** Solo dígitos, como lo pide wa.me. */
  whatsapp: string | null;
}

/** Las palabras del formulario de Facebook, que no siempre son las de acá. */
const COMBUSTIBLE_EN_FACEBOOK: Record<Combustible, string> = {
  nafta: "Gasolina",
  diesel: "Diésel",
  gnc: "GNC",
  hibrido: "Híbrido",
  electrico: "Eléctrico",
};
/** Y las que lee el comprador en la descripción. */
const COMBUSTIBLE: Record<Combustible, string> = { ...COMBUSTIBLE_EN_FACEBOOK, nafta: "Nafta" };
const TRANSMISION: Record<Transmision, string> = { manual: "Manual", automatica: "Automática" };
const CARROCERIA: Record<Carroceria, string> = {
  sedan: "Sedán",
  hatchback: "Hatchback",
  suv: "SUV",
  pickup: "Pickup",
  coupe: "Coupé",
  familiar: "Familiar",
  convertible: "Convertible",
  monovolumen: "Monovolumen",
  utilitario: "Utilitario",
  otro: "Otro",
};

export const OBLIGATORIOS = ["marca", "modelo", "anio", "kilometros", "precio", "fotos", "ubicacion", "whatsapp"] as const;
export const RECOMENDADOS = ["carroceria", "combustible", "transmision"] as const;
export type Obligatorio = (typeof OBLIGATORIOS)[number];
export type Recomendado = (typeof RECOMENDADOS)[number];

export type ClaveDeCampo =
  | "ubicacion"
  | "anio"
  | "marca"
  | "modelo"
  | "millaje"
  | "precio"
  | "carroceria"
  | "combustible"
  | "transmision";

/** Un casillero del formulario: lo que se ve y lo que se copia. `null` es que la ficha no lo tiene. */
export interface CampoDelFormulario {
  clave: ClaveDeCampo;
  /** Cómo se llama en el formulario de Facebook. */
  en_facebook: string;
  valor: string | null;
}

export interface Paquete {
  titulo: string;
  campos: CampoDelFormulario[];
  faltan: { obligatorios: Obligatorio[]; recomendados: Recomendado[] };
  /** El precio como se lee: "$ 25.000.000" o "US$ 15.000". */
  precio: string;
  moneda: string;
  tipo_de_precio: FichaGuardada["tipo_de_precio"];
  /** La parte que la persona puede reescribir. */
  descripcion_editable: string;
  descripcion_automatica: string;
  /** Lo que se pega en Facebook: el precio y el WhatsApp los pone siempre el código. */
  descripcion: string;
  avisos: Problema[];
}

const miles = (n: number) => n.toLocaleString("es-AR");
const lleno = (s: string | null | undefined): s is string => typeof s === "string" && s.trim() !== "";

/** Un 0 km sin kilómetros cargados tiene 0; un usado sin el dato, no se sabe. */
const kilometrosDe = (f: UnidadDelStock["ficha"]) => f.kilometros ?? (f.condicion === "0km" ? 0 : null);

export function linkDeWhatsapp(digitos: string): string {
  return `https://wa.me/${digitos}`;
}

/** Marca, modelo y versión; sin ficha cargada, el nombre del stock. */
export function nombreDelAuto(u: UnidadDelStock): string {
  const partes = [u.marca, u.ficha.modelo, u.ficha.version].filter(lleno).map((s) => s.trim());
  return partes.length > 0 ? partes.join(" ") : u.nombre.trim();
}

export function tituloDe(u: UnidadDelStock): string {
  return u.ficha.anio === null ? nombreDelAuto(u) : `${nombreDelAuto(u)} ${u.ficha.anio}`;
}

export function faltantesDe(u: UnidadDelStock, a: DatosDeLaAgencia): Paquete["faltan"] {
  const tiene: Record<Obligatorio | Recomendado, boolean> = {
    marca: lleno(u.marca),
    modelo: lleno(u.ficha.modelo),
    anio: u.ficha.anio !== null,
    kilometros: kilometrosDe(u.ficha) !== null,
    precio: u.precio_cents > 0,
    fotos: u.fotos.length > 0,
    ubicacion: lleno(a.ubicacion),
    whatsapp: lleno(a.whatsapp),
    carroceria: u.ficha.carroceria !== null,
    combustible: u.ficha.combustible !== null,
    transmision: u.ficha.transmision !== null,
  };
  return {
    obligatorios: OBLIGATORIOS.filter((c) => !tiene[c]),
    recomendados: RECOMENDADOS.filter((c) => !tiene[c]),
  };
}

function descripcionAutomatica(u: UnidadDelStock): string {
  const f = u.ficha;
  const km = kilometrosDe(f);
  const datos = [
    f.condicion === "0km" ? "Condición: 0 km" : "Condición: usado",
    f.anio !== null && `Año: ${f.anio}`,
    f.condicion === "usado" && km !== null && `Kilómetros: ${miles(km)}`,
    f.carroceria && f.carroceria !== "otro" && `Carrocería: ${CARROCERIA[f.carroceria]}`,
    f.combustible && `Combustible: ${COMBUSTIBLE[f.combustible]}`,
    f.transmision && `Transmisión: ${TRANSMISION[f.transmision]}`,
    lleno(f.color) && `Color: ${f.color.trim()}`,
  ].filter((x): x is string => typeof x === "string");
  return [tituloDe(u), datos.map((d) => `• ${d}`).join("\n"), u.descripcion?.trim()].filter(lleno).join("\n\n").slice(0, 4000);
}

/** La primera línea de la descripción. Con precio de entrega, lo aclara antes que nada. */
function lineaDePrecio(u: UnidadDelStock): string | null {
  if (u.precio_cents <= 0) return null;
  const precio = precoSemCentavosZerados(u.precio_cents, u.moneda);
  return u.ficha.tipo_de_precio === "entrega"
    ? `El precio publicado, ${precio}, es la entrega. El saldo se financia.`
    : `Precio: ${precio}`;
}

/**
 * Lo que conviene mirar en un texto editado: un importe o kilómetros que no son
 * los de la unidad, una promesa de crédito, o algo del auto que no está ni en la
 * descripción que cargó la agencia.
 */
export function avisosDelTexto(cuerpo: string, u: UnidadDelStock): Problema[] {
  const textos = (copy: string) => ({ gancho: "", guion: "", copy, grabacion: { plano: "", lugar: "", que_mostrar: "" } });
  const unidad = { precio_cents: u.precio_cents, kilometros: kilometrosDe(u.ficha) };
  const yaDicho = new Set(controlarTextos(textos(u.descripcion ?? ""), unidad).map((p) => `${p.tipo}:${p.detalle}`));
  return controlarTextos(textos(cuerpo), unidad).filter(
    (p) => p.tipo === "importe" || p.tipo === "kilometros" || p.tipo === "promesa" || !yaDicho.has(`${p.tipo}:${p.detalle}`),
  );
}

export function armarPaquete(u: UnidadDelStock, a: DatosDeLaAgencia, descripcionGuardada: string | null = null): Paquete {
  const f = u.ficha;
  const km = kilometrosDe(f);
  const campos: CampoDelFormulario[] = [
    { clave: "ubicacion", en_facebook: "Ubicación", valor: a.ubicacion },
    { clave: "anio", en_facebook: "Año", valor: f.anio === null ? null : String(f.anio) },
    { clave: "marca", en_facebook: "Marca", valor: lleno(u.marca) ? u.marca.trim() : null },
    { clave: "modelo", en_facebook: "Modelo", valor: lleno(f.modelo) ? [f.modelo, f.version].filter(lleno).map((s) => s.trim()).join(" ") : null },
    { clave: "millaje", en_facebook: "Millaje", valor: km === null ? null : String(km) },
    { clave: "precio", en_facebook: "Precio", valor: u.precio_cents > 0 ? String(Math.round(u.precio_cents / 100)) : null },
    { clave: "carroceria", en_facebook: "Carrocería", valor: f.carroceria && CARROCERIA[f.carroceria] },
    { clave: "combustible", en_facebook: "Tipo de combustible", valor: f.combustible && COMBUSTIBLE_EN_FACEBOOK[f.combustible] },
    { clave: "transmision", en_facebook: "Transmisión", valor: f.transmision && TRANSMISION[f.transmision] },
  ];
  const automatica = descripcionAutomatica(u);
  const cuerpo = descripcionGuardada ?? automatica;
  const whatsapp = lleno(a.whatsapp) ? linkDeWhatsapp(a.whatsapp) : null;
  return {
    titulo: tituloDe(u),
    campos,
    faltan: faltantesDe(u, a),
    precio: precoSemCentavosZerados(u.precio_cents, u.moneda),
    moneda: u.moneda,
    tipo_de_precio: f.tipo_de_precio,
    descripcion_editable: cuerpo,
    descripcion_automatica: automatica,
    descripcion: [lineaDePrecio(u), cuerpo, whatsapp && `WhatsApp: ${whatsapp}`].filter(lleno).join("\n\n"),
    avisos: avisosDelTexto(cuerpo, u),
  };
}

/** El `datos.txt` de la descarga: los casilleros en orden y la descripción lista para pegar. */
export function textoDeLaDescarga(p: Paquete): string {
  return [
    p.titulo,
    p.campos.map((c) => `${c.en_facebook}: ${c.valor ?? "(falta en la ficha)"}`).join("\n"),
    `Moneda: ${p.moneda === "USD" ? "dólares" : "pesos"}. Revisala en el formulario antes de publicar.`,
    p.tipo_de_precio === "entrega" ? "El precio es la entrega, no el total." : null,
    "El estado del auto y el título limpio los elegís vos: AutoVenta no tiene esos datos.",
    `DESCRIPCIÓN\n\n${p.descripcion}`,
  ]
    .filter(lleno)
    .join("\n\n")
    .concat("\n");
}

/** "Toyota Corolla XEi 2021" → "toyota-corolla-xei-2021", para el nombre del ZIP. */
export function nombreDeArchivo(titulo: string): string {
  const limpio = titulo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
  return limpio || "unidad";
}
