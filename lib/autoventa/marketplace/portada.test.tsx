/** @vitest-environment node */
import { createRequire } from "node:module";

import { unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { medidasDeFoto } from "./medidas-de-foto";
import { dibujarPortada, textoDibujable, ubicarFoto, type DatosDeLaPortada } from "./portada";
import { armarZip } from "./servidor";

// `@napi-rs/canvas` llega con `pdfjs-dist`: la prueba lo pide desde ahí para no sumar una dependencia.
interface Lienzo {
  getContext(tipo: "2d"): CanvasRenderingContext2D;
  toBuffer(tipo: "image/png" | "image/jpeg", calidad?: number): Buffer;
}
const { createCanvas, loadImage } = createRequire(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"))(
  "@napi-rs/canvas",
) as {
  createCanvas(ancho: number, alto: number): Lienzo;
  loadImage(b: Buffer): Promise<HTMLImageElement>;
};

const ROJO = [220, 30, 30];
const AZUL = [30, 60, 220];

/** Una foto partida al medio: rojo a la izquierda (o arriba) y azul al otro lado. */
function foto(ancho: number, alto: number, corte: "vertical" | "horizontal", tipo: "jpeg" | "png" = "jpeg"): Uint8Array {
  const c = createCanvas(ancho, alto);
  const g = c.getContext("2d");
  g.fillStyle = `rgb(${ROJO.join(",")})`;
  g.fillRect(0, 0, ancho, alto);
  g.fillStyle = `rgb(${AZUL.join(",")})`;
  if (corte === "vertical") g.fillRect(ancho / 2, 0, ancho / 2, alto);
  else g.fillRect(0, alto / 2, ancho, alto / 2);
  return new Uint8Array(tipo === "png" ? c.toBuffer("image/png") : c.toBuffer("image/jpeg", 95));
}

/** Le agrega el EXIF con el que un celular dice cómo girar la foto. */
function conOrientacion(jpeg: Uint8Array, orientacion: number): Uint8Array {
  const tiff = Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientacion, 0, 0, 0, 0, 0, 0]);
  const cuerpo = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const largo = Buffer.alloc(2);
  largo.writeUInt16BE(cuerpo.length + 2);
  return new Uint8Array(Buffer.concat([Buffer.from(jpeg.slice(0, 2)), Buffer.from([0xff, 0xe1]), largo, cuerpo, Buffer.from(jpeg.slice(2))]));
}

const base: Omit<DatosDeLaPortada, "foto"> = {
  logo: null,
  colores: { fondo: "#ffffff", principal: "#0a7d33", detalle: "#0a7d33" },
  titulo: "Toyota Corolla XEi",
  anio: "2021",
  precio: "$ 25.000.000",
  esEntrega: false,
  encuadre: "centro",
  luz: "original",
};

async function pixeles(png: Uint8Array | null) {
  expect(png).not.toBeNull();
  const img = await loadImage(Buffer.from(png!));
  const c = createCanvas(img.width, img.height);
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  return { ancho: img.width, alto: img.height, en: (x: number, y: number) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)] };
}
const cerca = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]!) < 25);

describe("las medidas", () => {
  it("lee JPEG, PNG y el giro del EXIF", () => {
    expect(medidasDeFoto(foto(400, 300, "vertical"))).toEqual({ ancho: 400, alto: 300, giro: 0 });
    expect(medidasDeFoto(foto(400, 300, "vertical", "png"))).toEqual({ ancho: 400, alto: 300, giro: 0 });
    expect(medidasDeFoto(conOrientacion(foto(400, 300, "vertical"), 6))).toEqual({ ancho: 400, alto: 300, giro: 90 });
    expect(medidasDeFoto(conOrientacion(foto(400, 300, "vertical"), 8))?.giro).toBe(270);
  });
  it("un archivo cortado o de otro tipo no se mide", () => {
    expect(medidasDeFoto(foto(400, 300, "vertical").slice(0, 60))).toBeNull();
    expect(medidasDeFoto(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("la portada", () => {
  it("la foto horizontal entra entera a lo ancho", async () => {
    const p = await pixeles(await dibujarPortada({ ...base, foto: foto(1200, 900, "vertical") }));
    expect([p.ancho, p.alto]).toEqual([1080, 1080]);
    expect(cerca(p.en(4, 400), ROJO)).toBe(true);
    expect(cerca(p.en(1075, 400), AZUL)).toBe(true);
    expect(cerca(p.en(4, 1070), [255, 255, 255])).toBe(true);
  });

  it("la vertical respeta el encuadre", async () => {
    const vertical = foto(900, 1600, "horizontal");
    const arriba = await pixeles(await dibujarPortada({ ...base, foto: vertical, encuadre: "arriba" }));
    const abajo = await pixeles(await dibujarPortada({ ...base, foto: vertical, encuadre: "abajo" }));
    expect(cerca(arriba.en(540, 400), ROJO)).toBe(true);
    expect(cerca(abajo.en(540, 400), AZUL)).toBe(true);
  });

  it.each([
    // Guardada acostada con rojo a la izquierda: a 90° el rojo queda arriba, a 270° abajo.
    [6, "arriba", ROJO],
    [6, "abajo", AZUL],
    [8, "arriba", AZUL],
    [8, "abajo", ROJO],
  ] as const)("endereza la foto del celular (EXIF %s, encuadre %s)", async (orientacion, encuadre, color) => {
    const f = conOrientacion(foto(1600, 900, "vertical"), orientacion);
    const p = await pixeles(await dibujarPortada({ ...base, foto: f, encuadre }));
    for (const x of [4, 540, 1075]) expect(cerca(p.en(x, 300), color)).toBe(true);
  });

  it("al revés (EXIF 3) la da vuelta", async () => {
    const p = await pixeles(await dibujarPortada({ ...base, foto: conOrientacion(foto(1200, 900, "vertical"), 3) }));
    expect(cerca(p.en(4, 400), AZUL)).toBe(true);
    expect(cerca(p.en(1075, 400), ROJO)).toBe(true);
  });

  it("sin foto legible no inventa una portada", async () => {
    expect(await dibujarPortada({ ...base, foto: new Uint8Array([1, 2, 3]) })).toBeNull();
  });

  it("la foto siempre ocupa el ancho entero y deja lugar para la franja", () => {
    for (const m of [{ ancho: 1920, alto: 1080, giro: 0 }, { ancho: 900, alto: 1600, giro: 0 }, { ancho: 1600, alto: 900, giro: 90 }]) {
      const { alto, img } = ubicarFoto(m, "centro");
      expect(m.giro === 90 ? img.height : img.width).toBe(1080);
      expect(alto).toBeLessThanOrEqual(810);
    }
  });

  it("deja solo caracteres que la tipografía tiene", () => {
    expect(textoDibujable("Citroën ñandú 🚗 汽车  US$\u00a015.000")).toBe("Citroën ñandú US$ 15.000");
  });
});

it("el ZIP lleva la portada, las fotos en orden y el texto", () => {
  const a = new Uint8Array([1]);
  const b = new Uint8Array([2]);
  const zip = unzipSync(armarZip(new Uint8Array([9]), [{ camino: "o/p/x.jpg", bytes: a }, { camino: "o/p/y.png", bytes: b }], "Año\nDos"));
  expect(Object.keys(zip)).toEqual(["01-portada.png", "02-foto.jpg", "03-foto.png", "datos.txt"]);
  expect(zip["02-foto.jpg"]).toEqual(a);
  expect(zip["03-foto.png"]).toEqual(b);
  expect(Buffer.from(zip["datos.txt"]!).toString("utf8")).toBe("\ufeffAño\r\nDos");
});
