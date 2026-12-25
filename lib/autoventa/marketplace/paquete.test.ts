import { describe, expect, it } from "vitest";

import { armarPaquete, avisosDelTexto, nombreDeArchivo, textoDeLaDescarga, type UnidadDelStock } from "./paquete";

const unidad = (cambios: Partial<UnidadDelStock> = {}, ficha: Partial<UnidadDelStock["ficha"]> = {}): UnidadDelStock => ({
  id: "p1",
  nombre: "Corolla gris",
  descripcion: "Único dueño, service oficial.",
  marca: "Toyota",
  precio_cents: 2_500_000_000,
  moneda: "ARS",
  fotos: ["org/p1/a.jpg"],
  ficha: {
    condicion: "usado", modelo: "Corolla", version: "XEi", anio: 2021, kilometros: 62000, combustible: "nafta",
    transmision: "automatica", color: "Gris", carroceria: "sedan", tipo_de_precio: "total", ...ficha,
  },
  ...cambios,
});
const agencia = { ubicacion: "Calle Ficticia 123, Neuquén", whatsapp: "5492990000000" };
const WHATSAPP = "https://wa.me/5492990000000";
const campo = (p: ReturnType<typeof armarPaquete>, clave: string) => p.campos.find((c) => c.clave === clave)?.valor;

describe("los datos del formulario", () => {
  it("usa las palabras de Facebook y números listos para pegar", () => {
    const p = armarPaquete(unidad(), agencia);
    expect(p.titulo).toBe("Toyota Corolla XEi 2021");
    expect(campo(p, "combustible")).toBe("Gasolina");
    expect(campo(p, "millaje")).toBe("62000");
    expect(campo(p, "precio")).toBe("25000000");
    expect(campo(p, "carroceria")).toBe("Sedán");
    expect(p.faltan).toEqual({ obligatorios: [], recomendados: [] });
  });

  it("dice lo que falta y no lo inventa", () => {
    const p = armarPaquete(
      unidad({ marca: " ", precio_cents: 0, fotos: [], descripcion: null }, {
        modelo: null, version: null, anio: null, kilometros: null, combustible: null, transmision: null, carroceria: null, color: null,
      }),
      { ubicacion: null, whatsapp: null },
    );
    expect(p.faltan.obligatorios).toEqual(["marca", "modelo", "anio", "kilometros", "precio", "fotos", "ubicacion", "whatsapp"]);
    expect(p.faltan.recomendados).toEqual(["carroceria", "combustible", "transmision"]);
    expect(p.campos.every((c) => c.valor === null)).toBe(true);
    expect(p.descripcion).toBe("Corolla gris\n\n• Condición: usado");
    expect(textoDeLaDescarga(p)).toContain("Año: (falta en la ficha)");
  });

  it("un 0 km sin kilómetros cargados tiene 0; un usado no", () => {
    expect(campo(armarPaquete(unidad({}, { condicion: "0km", kilometros: null }), agencia), "millaje")).toBe("0");
    expect(armarPaquete(unidad({}, { kilometros: null }), agencia).faltan.obligatorios).toEqual(["kilometros"]);
  });
});

describe("el precio", () => {
  it("total: lo pone primero", () => {
    expect(armarPaquete(unidad(), agencia).descripcion).toMatch(/^Precio: \$\s?25\.000\.000\n/);
  });
  it("entrega: lo aclara antes que nada, también con texto propio", () => {
    const p = armarPaquete(unidad({}, { tipo_de_precio: "entrega" }), agencia, "Mi texto");
    expect(p.descripcion).toMatch(/^El precio publicado, \$\s?25\.000\.000, es la entrega\. El saldo se financia\.\n\nMi texto/);
    expect(textoDeLaDescarga(p)).toContain("El precio es la entrega, no el total.");
  });
  it("dólares: no convierte y avisa la moneda", () => {
    const p = armarPaquete(unidad({ moneda: "USD", precio_cents: 1_500_000 }), agencia);
    expect(campo(p, "precio")).toBe("15000");
    expect(p.descripcion).toMatch(/^Precio: US\$\s?15\.000\n/);
    expect(textoDeLaDescarga(p)).toContain("Moneda: dólares");
  });
});

describe("la descripción", () => {
  it("el WhatsApp va siempre, aunque la persona reescriba el texto", () => {
    expect(armarPaquete(unidad(), agencia).descripcion.endsWith(`WhatsApp: ${WHATSAPP}`)).toBe(true);
    const editada = armarPaquete(unidad(), agencia, "Mi texto");
    expect(editada.descripcion).toContain("\n\nMi texto\n\n");
    expect(editada.descripcion.endsWith(`WhatsApp: ${WHATSAPP}`)).toBe(true);
    expect(editada.descripcion_editable).toBe("Mi texto");
  });
  it("la automática lleva la ficha y el texto que cargó la agencia, sin avisos", () => {
    const p = armarPaquete(unidad(), agencia);
    expect(p.descripcion_automatica).toContain("• Kilómetros: 62.000");
    expect(p.descripcion_automatica).toContain("• Combustible: Nafta");
    expect(p.descripcion_automatica).toContain("Único dueño, service oficial.");
    expect(p.avisos).toEqual([]);
  });
  it("avisa un precio o kilómetros que no son los de la unidad, y promesas", () => {
    const tipos = (t: string) => avisosDelTexto(t, unidad()).map((a) => a.tipo);
    expect(tipos("Sale $ 25.000.000 con 62.000 km")).toEqual([]);
    expect(tipos("Sale $ 24.000.000")).toEqual(["importe"]);
    expect(tipos("Tiene 40.000 km")).toEqual(["kilometros"]);
    expect(tipos("Crédito aprobado en el acto")).toEqual(["promesa"]);
  });
  it("avisa una afirmación del auto que la agencia no cargó", () => {
    const tipos = (t: string) => avisosDelTexto(t, unidad()).map((a) => `${a.tipo}:${a.detalle}`);
    expect(tipos("Único dueño")).toEqual([]);
    expect(tipos("Papeles al día")).toEqual(["estado:papeles al dia"]);
  });
});

it("el nombre del ZIP sale sin acentos ni signos", () => {
  expect(nombreDeArchivo("Citroën C4 1.6 / Fénix 2020")).toBe("citroen-c4-1-6-fenix-2020");
  expect(nombreDeArchivo("///")).toBe("unidad");
});
