/**
 * Decodifica un logo en el navegador para `coloresDelLogo`. Reduce a 240 px: los
 * colores de una marca no dependen del tamaño y así responde al instante.
 */
import type { Pixeles } from "./colores-del-logo";

const LADO = 240;

export async function pixelesDelLogo(archivo: Blob): Promise<Pixeles> {
  const bitmap = await createImageBitmap(archivo);
  try {
    const escala = Math.min(1, LADO / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * escala));
    const height = Math.max(1, Math.round(bitmap.height * escala));
    const lienzo = document.createElement("canvas");
    lienzo.width = width;
    lienzo.height = height;
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas_no_disponible");
    ctx.drawImage(bitmap, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  } finally {
    bitmap.close();
  }
}
