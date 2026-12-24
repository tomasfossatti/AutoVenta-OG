/**
 * Las piezas de una unidad (fork AutoVenta, F4): post de 1080×1350 e historia de
 * 1080×1920, en tres diseños, con la foto, los datos y la marca de la agencia.
 *
 * Solo dibuja: no lee la base ni la red. Sale en JPEG porque es el único formato
 * que acepta Instagram.
 */
import { ImageResponse } from "next/og";
import type { ReactElement } from "react";
import sharp from "sharp";

import { razaoDeContraste } from "@/lib/branding/contraste";

import { FUENTE_TEXTO, FUENTE_TITULO } from "./fuentes";
import { MEDIDAS, type FormatoDePieza, type Variante } from "./reglas";

export type DatosDePieza = {
  /** Los bytes de la foto, tal como están en el stock. */
  foto: Buffer;
  /** `data:` del logo, o null si la agencia no lo cargó. */
  logo: string | null;
  agencia: string;
  nombre: string;
  /** "2021", "45.000 km", "Diésel"… en orden de importancia. */
  datos: string[];
  precio: string | null;
  /** "Entrega" cuando el monto no es el precio total. */
  precioRotulo?: string | null;
  color: string;
};

const TINTA = "#14171c";
const BLANCO = "#ffffff";
const fuente = (b64: string) => Uint8Array.from(Buffer.from(b64, "base64")).buffer;
const letraSobre = (fondo: string) => (razaoDeContraste(fondo, BLANCO) >= 4 ? BLANCO : TINTA);

/** La letra más grande con la que el nombre entra en tres renglones. */
function tamanoDelNombre(nombre: string, maximo: number): number {
  const largoDePalabra = Math.max(...nombre.split(/\s+/).map((p) => p.length));
  const porLargo = nombre.length <= 18 ? 1 : nombre.length <= 32 ? 0.82 : nombre.length <= 48 ? 0.66 : 0.54;
  return Math.round(Math.min(maximo * porLargo, 1450 / Math.max(largoDePalabra, 1)));
}

function Marca({ d, letra }: { d: DatosDePieza; letra: string }) {
  if (!d.logo) {
    return <div style={{ display: "flex", fontFamily: "Titulo", fontSize: 38, color: letra }}>{d.agencia}</div>;
  }
  // Sobre blanco: no se sabe si el logo es claro u oscuro, y casi todos se diseñan para fondo blanco.
  return (
    <div style={{ display: "flex", background: BLANCO, borderRadius: 18, padding: "16px 24px" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={d.logo} alt="" width={210} height={84} style={{ objectFit: "contain" }} />
    </div>
  );
}

function Datos({ d, letra, tamano }: { d: DatosDePieza; letra: string; tamano: number }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", fontSize: tamano, color: letra }}>{d.datos.join("  ·  ")}</div>
  );
}

function Nombre({ d, letra, maximo }: { d: DatosDePieza; letra: string; maximo: number }) {
  return (
    <div
      style={{
        display: "flex",
        fontFamily: "Titulo",
        fontSize: tamanoDelNombre(d.nombre, maximo),
        lineHeight: 1.04,
        letterSpacing: -2,
        color: letra,
      }}
    >
      {d.nombre}
    </div>
  );
}

function Precio({ d, letra, tamano }: { d: DatosDePieza; letra: string; tamano: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", color: letra }}>
      {d.precioRotulo ? <div style={{ display: "flex", fontSize: Math.round(tamano * 0.5), lineHeight: 1.1 }}>{d.precioRotulo}</div> : null}
      <div style={{ display: "flex", fontFamily: "Titulo", fontSize: tamano, lineHeight: 1.1, whiteSpace: "nowrap" }}>{d.precio ?? ""}</div>
    </div>
  );
}

type Cuadro = { d: DatosDePieza; foto: string; historia: boolean };
type Recorte = { ancho: number; alto: number };

/** La foto arriba y los datos en una franja del color de la agencia. */
function Franja({ d, foto, historia, ancho, alto }: Cuadro & Recorte) {
  const letra = letraSobre(d.color);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: d.color }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={foto} alt="" width={ancho} height={alto} />
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: historia ? "flex-start" : "space-between",
          gap: historia ? 40 : 0,
          padding: historia ? "64px 72px" : "44px 64px 52px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <Nombre d={d} letra={letra} maximo={historia ? 112 : 88} />
          <Datos d={d} letra={letra} tamano={historia ? 46 : 38} />
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Precio d={d} letra={letra} tamano={historia ? 76 : 62} />
          <Marca d={d} letra={letra} />
        </div>
      </div>
    </div>
  );
}

/** La foto a pantalla completa, con los datos sobre un degradado oscuro. */
function Completa({ d, foto, historia, ancho, alto }: Cuadro & Recorte) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: TINTA }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={foto} alt="" width={ancho} height={alto} style={{ position: "absolute", top: 0, left: 0 }} />
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          display: "flex",
          backgroundImage:
            "linear-gradient(to bottom, rgba(10,12,16,0.45) 0%, rgba(10,12,16,0) 24%, rgba(10,12,16,0) 42%, rgba(10,12,16,0.94) 82%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          alignItems: "flex-start",
          // En la historia, Instagram tapa los bordes de arriba y de abajo.
          padding: historia ? "260px 72px 350px" : "56px 64px 64px",
        }}
      >
        <Marca d={d} letra={BLANCO} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 24 }}>
          <Nombre d={d} letra={BLANCO} maximo={historia ? 124 : 104} />
          <Datos d={d} letra={BLANCO} tamano={historia ? 46 : 40} />
          {d.precio ? (
            <div
              style={{
                display: "flex",
                background: d.color,
                padding: "14px 32px",
                borderRadius: 16,
                marginTop: 8,
              }}
            >
              <Precio d={d} letra={letraSobre(d.color)} tamano={historia ? 74 : 62} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Fondo claro, la foto enmarcada y mucho aire: la que mejor se lee con fotos oscuras. */
function Marco({ d, foto, historia, ancho, alto }: Cuadro & Recorte) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "#f4f3f0",
        padding: historia ? "260px 60px 0" : "56px 60px",
        gap: historia ? 48 : 36,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Marca d={d} letra={TINTA} />
        {d.precio ? <Precio d={d} letra={TINTA} tamano={historia ? 72 : 62} /> : null}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={foto} alt="" width={ancho} height={alto} style={{ borderRadius: 28 }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ display: "flex", width: 120, height: 12, borderRadius: 6, background: d.color }} />
        <Nombre d={d} letra={TINTA} maximo={historia ? 108 : 84} />
        <Datos d={d} letra="#3d434c" tamano={historia ? 46 : 38} />
      </div>
    </div>
  );
}

const DISENOS: Record<Variante, { dibujo: (p: Cuadro & Recorte) => ReactElement; foto: Record<FormatoDePieza, Recorte> }> = {
  franja: { dibujo: Franja, foto: { post: { ancho: 1080, alto: 890 }, historia: { ancho: 1080, alto: 1000 } } },
  completa: { dibujo: Completa, foto: { post: { ancho: 1080, alto: 1350 }, historia: { ancho: 1080, alto: 1920 } } },
  marco: { dibujo: Marco, foto: { post: { ancho: 960, alto: 800 }, historia: { ancho: 960, alto: 860 } } },
};

/**
 * La foto en la medida del diseño. Si es apaisada y el lugar es muy alto,
 * recortarla a lo bruto dejaría medio auto afuera: va casi entera, sobre un
 * fondo hecho con la misma foto desenfocada.
 */
async function recortar(original: Buffer, { ancho, alto }: Recorte): Promise<Buffer> {
  // `rotate()` sin argumento aplica la orientación que guardó el celular.
  const derecha = await sharp(original).rotate().toBuffer({ resolveWithObject: true });
  const recorte = (w: number, h: number) => sharp(derecha.data).resize(w, h, { fit: "cover", position: "centre" });
  const altoEntera = (ancho * derecha.info.height) / derecha.info.width;
  if (altoEntera >= alto * 0.66) return recorte(ancho, alto).jpeg({ quality: 90 }).toBuffer();
  const altoFoto = Math.round(altoEntera * 1.15);
  const fondo = await recorte(ancho, alto).blur(40).modulate({ brightness: 0.6 }).toBuffer();
  // Los bordes de arriba y de abajo se funden con el fondo: sin esto queda una línea marcada.
  const fundido = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${altoFoto}"><linearGradient id="f" x2="0" y2="1"><stop stop-opacity="0"/><stop offset=".14"/><stop offset=".86"/><stop offset="1" stop-opacity="0"/></linearGradient><rect width="100%" height="100%" fill="url(#f)"/></svg>`,
  );
  const foto = await recorte(ancho, altoFoto).ensureAlpha().composite([{ input: fundido, blend: "dest-in" }]).png().toBuffer();
  return sharp(fondo)
    .composite([{ input: foto, left: 0, top: Math.round((alto - altoFoto) * 0.38) }])
    .jpeg({ quality: 90 })
    .toBuffer();
}

export async function dibujarPieza(formato: FormatoDePieza, variante: Variante, d: DatosDePieza): Promise<Buffer> {
  const { dibujo: Dibujo, foto: recortes } = DISENOS[variante];
  const recorte = recortes[formato];
  const foto = await recortar(d.foto, recorte);
  const png = await new ImageResponse(
    <Dibujo d={d} foto={`data:image/jpeg;base64,${foto.toString("base64")}`} historia={formato === "historia"} {...recorte} />,
    {
      ...MEDIDAS[formato],
      fonts: [
        { name: "Texto", data: fuente(FUENTE_TEXTO), weight: 500, style: "normal" },
        { name: "Titulo", data: fuente(FUENTE_TITULO), weight: 800, style: "normal" },
      ],
    },
  ).arrayBuffer();
  return sharp(Buffer.from(png)).jpeg({ quality: 90 }).toBuffer();
}
