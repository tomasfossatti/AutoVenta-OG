/**
 * Los colores de una agencia a partir de su logo (fork AutoVenta).
 *
 * Entra la imagen ya decodificada (RGBA, como la da `getImageData`) y salen tres
 * papeles para el catálogo web: el fondo que va detrás del logo, el principal de
 * portada y bandas, y el de detalles para etiquetas y líneas. Es una sugerencia:
 * la persona ve los tres y corrige el que quiera antes de guardar.
 *
 * Puro y sin DOM. Quien decodifica es el navegador (`pixeles-del-logo.ts`): el
 * servidor nunca abre la imagen de un tercero.
 */
import { melhorFrenteSobre } from "@/lib/branding/contraste";
import { hexParaOklch, oklchParaHex, rgbParaHex, type Oklch } from "@/lib/branding/rampa";

export interface Pixeles {
  readonly data: ArrayLike<number>;
  readonly width: number;
  readonly height: number;
}

export interface ColoresDeMarca {
  fondo: string;
  principal: string;
  detalle: string;
}

export interface ColoresDelLogo extends ColoresDeMarca {
  /** Los colores que tiene el archivo, para mostrarlos al lado de los elegidos. */
  hallados: string[];
  /** El logo no tiene color: conviene que la persona elija el de detalles. */
  sinColor: boolean;
}

export const BLANCO = "#ffffff";
export const TINTA = "#14161a";
/** Lo que usa una agencia que todavía no eligió colores: legible y sin marca ajena. */
export const COLORES_NEUTROS: ColoresDeMarca = { fondo: BLANCO, principal: TINTA, detalle: TINTA };

type Rgb = [number, number, number];
interface Grupo {
  n: number;
  hex: string;
  o: Oklch;
}

/** Croma desde el que un tono se ve como color y no como gris. */
const CROMA_DE_COLOR = 0.05;
const distancia = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const aHex = ([r, g, b]: Rgb) => rgbParaHex({ r, g, b });
const giro = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};
const conColor = (o: Oklch) => o.C > CROMA_DE_COLOR;

/** El color del borde, si es opaco y parejo: ese es el fondo que la agencia ya eligió. */
function fondoDelArchivo({ data, width: w, height: h }: Pixeles): Rgb | null {
  const borde: number[] = [];
  for (let x = 0; x < w; x++) borde.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) borde.push(y * w, y * w + w - 1);
  const canal = (i: number, k: number) => data[i * 4 + k] ?? 0;
  const mediana = [0, 1, 2].map((k) => {
    const orden = borde.map((i) => canal(i, k)).sort((a, b) => a - b);
    return orden[orden.length >> 1] ?? 0;
  }) as Rgb;
  const iguales = borde.filter(
    (i) => canal(i, 3) > 200 && distancia([canal(i, 0), canal(i, 1), canal(i, 2)], mediana) < 30,
  );
  return iguales.length > borde.length * 0.85 ? mediana : null;
}

/** La tinta del logo (lo visible que no es fondo), agrupada por color parecido. */
function agrupar({ data }: Pixeles, fondo: Rgb | null) {
  const cubos = new Map<string, { n: number; suma: Rgb }>();
  let tinta = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) < 200) continue;
    const p: Rgb = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    if (fondo && distancia(p, fondo) < 48) continue;
    tinta++;
    const clave = p.map((v) => v >> 4).join();
    const c = cubos.get(clave) ?? { n: 0, suma: [0, 0, 0] as Rgb };
    c.n++;
    for (const k of [0, 1, 2] as const) c.suma[k] += p[k];
    cubos.set(clave, c);
  }
  let clara = 0;
  const grupos: Grupo[] = [];
  for (const c of [...cubos.values()].sort((a, b) => b.n - a.n)) {
    const hex = aHex(c.suma.map((v) => Math.round(v / c.n)) as Rgb);
    const o = hexParaOklch(hex);
    if (o.L > 0.9 && o.C < 0.04) clara += c.n;
    const parecido = grupos.find((g) =>
      conColor(o) && conColor(g.o)
        ? giro(g.o.h, o.h) < 24 && Math.abs(g.o.L - o.L) < 0.28
        : !conColor(o) && !conColor(g.o) && Math.abs(g.o.L - o.L) < 0.2,
    );
    if (parecido) parecido.n += c.n;
    else grupos.push({ n: c.n, hex, o });
  }
  return { grupos, tinta, clara };
}

export function coloresDelLogo(imagen: Pixeles): ColoresDelLogo {
  const borde = fondoDelArchivo(imagen);
  const { grupos, tinta, clara } = agrupar(imagen, borde);
  // Los tonos intermedios del borde suavizado de las letras no son de la marca.
  const vivos = grupos
    .filter(
      (g) =>
        conColor(g.o) &&
        g.n > tinta * 0.03 &&
        !grupos.some((x) => x !== g && conColor(x.o) && x.n > g.n * 4 && giro(x.o.h, g.o.h) < 24),
    )
    .sort((a, b) => b.n - a.n);
  const primero = vivos[0];
  const segundo = primero && vivos.find((g) => g !== primero && giro(g.o.h, primero.o.h) >= 35);
  const letrasClaras = tinta > 0 && clara > tinta * 0.45;

  const hexDelBorde = borde && aHex(borde);
  let fondo = BLANCO;
  if (borde && hexDelBorde && distancia(borde, [255, 255, 255]) > 24) fondo = hexDelBorde;
  // Letras blancas sobre transparente: sin un fondo oscuro detrás no se leen.
  else if (letrasClaras) fondo = primero ? oklchParaHex({ L: 0.24, C: Math.min(primero.o.C, 0.008), h: primero.o.h }) : TINTA;

  let principal = TINTA;
  let detalle = TINTA;
  if (hexDelBorde && hexParaOklch(hexDelBorde).L < 0.5) {
    principal = fondo;
    detalle = primero?.hex ?? BLANCO;
  } else if (primero && segundo) {
    // De dos colores, el más oscuro sostiene la portada y el otro resalta.
    const [oscuro, claro] = primero.o.L <= segundo.o.L ? [primero, segundo] : [segundo, primero];
    principal = oscuro.hex;
    detalle = claro.hex;
  } else if (primero) {
    const negro = grupos.find((g) => !conColor(g.o) && g.o.L < 0.4 && g.n > tinta * 0.12);
    principal = negro?.hex ?? (letrasClaras ? fondo : primero.hex);
    detalle = primero.hex;
  } else if (letrasClaras) {
    principal = fondo;
  }

  const hallados = [
    hexDelBorde,
    ...vivos.slice(0, 4).map((g) => g.hex),
    ...grupos.filter((g) => !conColor(g.o) && g.n > tinta * 0.08).map((g) => g.hex),
  ].filter((h): h is string => Boolean(h));
  return { fondo, principal, detalle, hallados: [...new Set(hallados)].slice(0, 6), sinColor: !primero };
}

type Papel = "fondo" | "principal" | "detalle";
export type VariablesDelCatalogo = Record<`--cw-${Papel | `${Papel}-texto` | "pagina"}`, string>;

/** Las variables de `catalogo-web.css`, con el texto que se lee sobre cada color. */
export function variablesDelCatalogo(c: ColoresDeMarca): VariablesDelCatalogo {
  const o = hexParaOklch(c.principal);
  return {
    "--cw-fondo": c.fondo,
    "--cw-fondo-texto": melhorFrenteSobre(c.fondo),
    "--cw-principal": c.principal,
    "--cw-principal-texto": melhorFrenteSobre(c.principal),
    "--cw-detalle": c.detalle,
    "--cw-detalle-texto": melhorFrenteSobre(c.detalle),
    "--cw-pagina": oklchParaHex({ L: 0.972, C: Math.min(0.006, o.C), h: o.h }),
  };
}
