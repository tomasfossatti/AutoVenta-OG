import { describe, expect, it } from "vitest";

import { razaoDeContraste } from "@/lib/branding/contraste";
import { hexParaOklch, hexParaRgb } from "@/lib/branding/rampa";

import { BLANCO, coloresDelLogo, TINTA, variablesDelCatalogo, type Pixeles } from "./colores-del-logo";

/** Un "logo" de 100×40: fondo (o transparente) y franjas verticales de color, sin tocar el borde. */
function logo(fondo: string | null, franjas: Array<[string, number]>): Pixeles {
  const width = 100;
  const height = 40;
  const data = new Uint8ClampedArray(width * height * 4);
  const pintar = (x: number, y: number, hex: string) => {
    const { r, g, b } = hexParaRgb(hex);
    data.set([r, g, b, 255], (y * width + x) * 4);
  };
  if (fondo) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pintar(x, y, fondo);
  let desde = 10;
  for (const [hex, ancho] of franjas) {
    for (let x = desde; x < desde + ancho; x++) for (let y = 8; y < 32; y++) pintar(x, y, hex);
    desde += ancho;
  }
  return { data, width, height };
}

/** El promedio de un color parejo puede redondear un punto: se compara a ojo humano. */
const parecido = (a: string, b: string) => {
  const x = hexParaRgb(a);
  const y = hexParaRgb(b);
  return Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b) < 6;
};

describe("coloresDelLogo", () => {
  it("negro con un color, sobre transparente: portada negra y detalles del color", () => {
    const c = coloresDelLogo(logo(null, [["#111111", 50], ["#e02020", 20]]));
    expect(c.fondo).toBe(BLANCO);
    expect(parecido(c.principal, "#111111")).toBe(true);
    expect(parecido(c.detalle, "#e02020")).toBe(true);
    expect(c.sinColor).toBe(false);
  });

  it("fondo oscuro propio: el catálogo lo respeta detrás del logo y en la portada", () => {
    const c = coloresDelLogo(logo("#0b1f3a", [["#ffffff", 40], ["#f5b301", 20]]));
    expect(parecido(c.fondo, "#0b1f3a")).toBe(true);
    expect(c.principal).toBe(c.fondo);
    expect(parecido(c.detalle, "#f5b301")).toBe(true);
  });

  it("dos colores: el más oscuro sostiene la portada, sin importar cuál ocupa más", () => {
    const c = coloresDelLogo(logo(BLANCO, [["#f59e0b", 45], ["#123c8c", 25]]));
    expect(parecido(c.principal, "#123c8c")).toBe(true);
    expect(parecido(c.detalle, "#f59e0b")).toBe(true);
  });

  it("letras blancas sobre transparente: pone un fondo oscuro para que se lean", () => {
    const c = coloresDelLogo(logo(null, [["#ffffff", 60]]));
    expect(hexParaOklch(c.fondo).L).toBeLessThan(0.3);
    expect(razaoDeContraste("#ffffff", c.fondo)).toBeGreaterThan(4.5);
    expect(c.sinColor).toBe(true);
  });

  it("logo sin color: avisa y propone la tinta neutra", () => {
    const c = coloresDelLogo(logo(BLANCO, [["#222222", 60]]));
    expect(c).toMatchObject({ fondo: BLANCO, principal: TINTA, detalle: TINTA, sinColor: true });
  });

  it("una imagen vacía no rompe", () => {
    expect(coloresDelLogo(logo(null, []))).toMatchObject({ fondo: BLANCO, principal: TINTA, sinColor: true });
  });
});

describe("variablesDelCatalogo", () => {
  it.each(["#ffeb3b", "#e02020", "#0b1f3a", "#7f7f7f", "#ffffff"])("sobre %s el texto se lee (4,5:1)", (color) => {
    const v = variablesDelCatalogo({ fondo: color, principal: color, detalle: color });
    for (const papel of ["fondo", "principal", "detalle"] as const) {
      expect(razaoDeContraste(v[`--cw-${papel}`], v[`--cw-${papel}-texto`])).toBeGreaterThanOrEqual(4.5);
    }
    expect(razaoDeContraste(v["--cw-pagina"], "#4b515b")).toBeGreaterThanOrEqual(4.5);
  });
});
