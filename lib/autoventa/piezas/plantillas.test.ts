// @vitest-environment node
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { dibujarPieza } from "./plantillas";
import { MEDIDAS, VARIANTES, type FormatoDePieza } from "./reglas";

const lienzo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#8899aa" } }).jpeg().toBuffer();

describe("dibujarPieza", () => {
  const casos = (Object.keys(MEDIDAS) as FormatoDePieza[]).flatMap((f) => VARIANTES.map((v) => [f, v] as const));
  it.each(casos)("%s en %s: JPEG con la medida de Instagram y menos de 5 MB", async (formato, variante) => {
    const imagen = await dibujarPieza(formato, variante, {
      foto: await lienzo(800, 600),
      logo: null,
      agencia: "Agencia",
      nombre: "Volkswagen Amarok Highline V6 Extreme",
      datos: ["2022", "45.000 km"],
      precio: "$ 58.900.000",
      color: "#f2c200",
    });
    const m = await sharp(imagen).metadata();
    expect([m.format, m.width, m.height]).toEqual(["jpeg", MEDIDAS[formato].width, MEDIDAS[formato].height]);
    expect(imagen.length).toBeLessThan(5 * 1024 * 1024);
  });
});
