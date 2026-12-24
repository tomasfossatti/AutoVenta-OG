/**
 * El tamaño y el giro de una foto, leídos de sus bytes (fork AutoVenta).
 *
 * El celular suele guardar la foto acostada y anotar en el EXIF cómo girarla.
 * `next/og` ignora esa nota y dibujaría el auto de costado, así que la portada
 * lo endereza con lo que se lee acá. Solo JPEG y PNG, los dos que acepta el stock.
 */

export interface Medidas {
  ancho: number;
  alto: number;
  /** Cuánto hay que girarla, en sentido horario, para verla derecha. */
  giro: 0 | 90 | 180 | 270;
}

const GIRO: Record<number, Medidas["giro"]> = { 3: 180, 6: 90, 8: 270 };

function giroDelExif(b: Buffer, desde: number, hasta: number): Medidas["giro"] {
  if (b.toString("latin1", desde, desde + 6) !== "Exif\0\0") return 0;
  const tiff = desde + 6;
  const orden = b.toString("latin1", tiff, tiff + 2);
  if (orden !== "II" && orden !== "MM") return 0;
  const u16 = (o: number) => (orden === "II" ? b.readUInt16LE(o) : b.readUInt16BE(o));
  const u32 = (o: number) => (orden === "II" ? b.readUInt32LE(o) : b.readUInt32BE(o));
  const ifd = tiff + u32(tiff + 4);
  if (ifd + 2 > hasta) return 0;
  const entradas = u16(ifd);
  for (let i = 0; i < entradas; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > hasta) return 0;
    if (u16(e) === 0x0112) return GIRO[u16(e + 8)] ?? 0;
  }
  return 0;
}

/** `null` cuando los bytes no son una imagen que se pueda medir. */
export function medidasDeFoto(bytes: Uint8Array): Medidas | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (b.readUInt32BE(0) === 0x89504e47) return conMedidas(b.readUInt32BE(16), b.readUInt32BE(20), 0);
    if (b.readUInt16BE(0) !== 0xffd8) return null;
    let giro: Medidas["giro"] = 0;
    let i = 2;
    while (i + 4 <= b.length) {
      if (b[i] !== 0xff) return null;
      const marca = b[i + 1]!;
      if (marca === 0xff) {
        i += 1; // relleno entre segmentos
        continue;
      }
      const largo = b.readUInt16BE(i + 2);
      if (marca === 0xe1) giro = giro || giroDelExif(b, i + 4, Math.min(i + 2 + largo, b.length));
      // SOF0 a SOF15, menos DHT (c4), JPG (c8) y DAC (cc).
      if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
        return conMedidas(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5), giro);
      }
      i += 2 + largo;
    }
  } catch {
    // Archivo cortado: se lee fuera del final.
  }
  return null;
}

function conMedidas(ancho: number, alto: number, giro: Medidas["giro"]): Medidas | null {
  return ancho > 0 && alto > 0 ? { ancho, alto, giro } : null;
}
