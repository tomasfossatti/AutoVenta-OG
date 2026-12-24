/**
 * La portada de la publicación: la foto real del auto arriba y una franja con el
 * logo, el modelo, el año y el precio abajo (fork AutoVenta).
 *
 * Se dibuja en cada pedido con el precio del momento y no se guarda; la foto
 * original no se toca. Nada va escrito sobre la foto y el ancho se respeta
 * entero, para no tapar ni cortar la trompa o la cola del auto. La única edición
 * de luz es subir el brillo, pareja para toda la imagen: el contraste, probado,
 * cambiaba el color del auto y escondía detalles en las sombras.
 */
import { ImageResponse } from "next/og";

import { farejarTipo } from "@/lib/branding/logo-arquivo";
import { melhorFrenteSobre, razaoDeContraste } from "@/lib/branding/contraste";
import { logger } from "@/lib/logger";
import type { ColoresDeMarca } from "@/lib/autoventa/colores-del-logo";

import { medidasDeFoto } from "./medidas-de-foto";
import type { Encuadre, Luz } from "./reglas";

export const LADO = 1080;
/** Hasta dónde llega la foto. El resto, 270 como mínimo, es la franja. */
const ALTO_MAXIMO_DE_LA_FOTO = 810;
const BRILLO: Record<Luz, string> = { original: "none", suave: "brightness(1.08)" };

export interface DatosDeLaPortada {
  foto: Uint8Array;
  logo: Uint8Array | null;
  colores: ColoresDeMarca;
  titulo: string;
  anio: string | null;
  precio: string;
  esEntrega: boolean;
  encuadre: Encuadre;
  luz: Luz;
}

/** Dónde va la foto: ancho completo, y si sobra alto se recorta según el encuadre. */
export function ubicarFoto(m: { ancho: number; alto: number; giro: number }, encuadre: Encuadre) {
  const acostada = m.giro === 90 || m.giro === 270;
  const [vistaAncho, vistaAlto] = acostada ? [m.alto, m.ancho] : [m.ancho, m.alto];
  const escala = LADO / vistaAncho;
  const altoEntero = Math.round(vistaAlto * escala);
  const alto = Math.min(ALTO_MAXIMO_DE_LA_FOTO, altoEntero);
  const sobra = altoEntero - alto;
  const arriba = encuadre === "arriba" ? 0 : encuadre === "abajo" ? -sobra : -Math.round(sobra / 2);
  const width = Math.round(m.ancho * escala);
  const height = Math.round(m.alto * escala);
  // La imagen gira sobre su centro: se la coloca para que, ya girada, ocupe el lugar.
  return { alto, img: { width, height, left: Math.round((LADO - width) / 2), top: arriba + Math.round((altoEntero - height) / 2) } };
}

/**
 * Solo letras latinas, números y signos comunes: para dibujar cualquier otro
 * carácter, `next/og` saldría a buscar una tipografía a internet.
 */
export function textoDibujable(s: string): string {
  return s
    .replace(/[^\u0020-\u007e\u00a0-\u017f]/g, "")
    .replace(/[\s\u00a0]+/g, " ")
    .trim();
}

function dataUri(bytes: Uint8Array): string | null {
  const tipo = farejarTipo(bytes);
  return tipo ? `data:${tipo};base64,${Buffer.from(bytes).toString("base64")}` : null;
}

/** El PNG de 1080×1080, o `null` si la foto no se puede leer. */
export async function dibujarPortada(d: DatosDeLaPortada): Promise<Uint8Array<ArrayBuffer> | null> {
  const medidas = medidasDeFoto(d.foto);
  const src = dataUri(d.foto);
  if (!medidas || !src) return null;
  const { alto, img } = ubicarFoto(medidas, d.encuadre);
  const { fondo, principal } = d.colores;
  const texto = melhorFrenteSobre(fondo);
  const colorDelPrecio = razaoDeContraste(principal, fondo) >= 4.5 ? principal : texto;

  const titulo = textoDibujable(d.titulo);
  const medidasDelLogo = d.logo ? medidasDeFoto(d.logo) : null;
  const logo = d.logo && medidasDelLogo ? dataUri(d.logo) : null;
  const escalaDelLogo = medidasDelLogo ? Math.min(250 / medidasDelLogo.ancho, 170 / medidasDelLogo.alto) : 0;

  const imagen = new ImageResponse(
    (
      <div style={{ width: LADO, height: LADO, display: "flex", position: "relative", background: fondo, color: texto }}>
        {/* La foto va suelta y la franja, encima, tapa lo que sobra: con `overflow: hidden`,
            `next/og` le comía los costados a la foto girada. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- next/og dibuja un <img> común */}
        <img
          src={src}
          alt=""
          width={img.width}
          height={img.height}
          style={{
            position: "absolute",
            left: img.left,
            top: img.top,
            transform: `rotate(${medidas.giro}deg)`,
            filter: BRILLO[d.luz],
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 0,
            top: alto,
            width: LADO,
            height: LADO - alto,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 48px",
            background: fondo,
            borderTop: `10px solid ${principal}`,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", width: logo ? 700 : 984 }}>
            <div style={{ display: "block", fontSize: titulo.length > 22 ? 42 : 54, lineHeight: 1.15, lineClamp: 2 }}>{titulo}</div>
            {d.anio ? <div style={{ display: "flex", fontSize: 38, marginTop: 4 }}>{d.anio}</div> : null}
            <div style={{ display: "flex", alignItems: "baseline", marginTop: 8, color: colorDelPrecio, fontSize: d.esEntrega ? 56 : 66 }}>
              {textoDibujable(d.esEntrega ? `Entrega ${d.precio}` : d.precio)}
            </div>
          </div>
          {logo && medidasDelLogo ? (
            // eslint-disable-next-line @next/next/no-img-element -- next/og dibuja un <img> común
            <img
              src={logo}
              alt=""
              width={Math.round(medidasDelLogo.ancho * escalaDelLogo)}
              height={Math.round(medidasDelLogo.alto * escalaDelLogo)}
            />
          ) : null}
        </div>
      </div>
    ),
    { width: LADO, height: LADO },
  );
  try {
    return new Uint8Array(await imagen.arrayBuffer());
  } catch (e) {
    logger.error("[autoventa/marketplace] no se pudo dibujar la portada", { detalle: (e as Error).message });
    return null;
  }
}
