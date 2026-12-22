import { describe, expect, it } from "vitest";

import {
  agruparEnLotes,
  fotosParaCargar,
  lotesPendientes,
  marcaDeLoteSchema,
  PAUSA_ENTRE_AUTOS_MS,
  remitenteDeLaMensaje,
  type MensajeDelGrupo,
  type Remitente,
} from "./stock-por-whatsapp";

const DUENO: Remitente = { clave: "+5493511111111", nombre: "Carlos", propio: false };
const SOCIO: Remitente = { clave: "+5493512222222", nombre: "Marta", propio: false };
const T0 = Date.parse("2026-12-19T13:00:00.000Z");

let n = 0;
function msg(
  tipo: "image" | "text",
  segundos: number,
  extra: Partial<MensajeDelGrupo> = {},
): MensajeDelGrupo {
  n += 1;
  return {
    id: `m-${String(n).padStart(3, "0")}`,
    tipo,
    texto: null,
    enviadoEn: new Date(T0 + segundos * 1000).toISOString(),
    remitente: DUENO,
    guardada: true,
    ...extra,
  };
}

describe("remitenteDeLaMensaje", () => {
  it("el autor de un grupo sale de group_sender, con nombre o teléfono", () => {
    expect(remitenteDeLaMensaje("inbound", { group_sender: { name: "Carlos", phone: "+5493511111111", lid: null } })).toEqual({
      clave: "+5493511111111",
      nombre: "Carlos",
      propio: false,
    });
    expect(remitenteDeLaMensaje("inbound", { group_sender: { name: null, phone: "+5493511111111", lid: null } })).toEqual({
      clave: "+5493511111111",
      nombre: "+5493511111111",
      propio: false,
    });
  });

  it("sin teléfono usa el lid como clave y no lo muestra", () => {
    expect(remitenteDeLaMensaje("inbound", { group_sender: { name: null, phone: null, lid: "123456789" } })).toEqual({
      clave: "123456789",
      nombre: null,
      propio: false,
    });
  });

  it("la mensagem que salió del número conectado es propia", () => {
    expect(remitenteDeLaMensaje("outbound", {})).toEqual({ clave: "propio", nombre: null, propio: true });
  });

  it("sin group_sender, o con basura, el autor es desconocido y la mensagem no se pierde", () => {
    expect(remitenteDeLaMensaje("inbound", {}).clave).toBe("desconocido");
    expect(remitenteDeLaMensaje("inbound", { group_sender: "x" }).clave).toBe("desconocido");
    expect(remitenteDeLaMensaje("inbound", null).clave).toBe("desconocido");
  });
});

describe("agruparEnLotes", () => {
  it("etapa 4: una respuesta o una novedad no se pegan al lote; el texto suelto que sí entra queda con su id", () => {
    const a = msg("image", 0);
    const b = msg("image", 2);
    const vendida = msg("text", 30, { texto: "vendida la Cronos" });
    const respuesta = msg("text", 40, { texto: "este tiene service", respondeA: "m-otra" });
    const [lote] = agruparEnLotes([a, b, vendida, respuesta]);
    expect(lote).toMatchObject({ fotos: [a.id, b.id], texto: null, textos: [] });

    const c = msg("image", 1000);
    const descripcion = msg("text", 1010, { texto: "Gol Trend 2015, precio $ 9.800.000" });
    const [conTexto] = agruparEnLotes([c, descripcion]);
    expect(conTexto).toMatchObject({ fotos: [c.id], texto: "Gol Trend 2015, precio $ 9.800.000", textos: [descripcion.id] });
  });

  it("un álbum con texto en la primera foto es un lote, con el texto y las fotos en orden", () => {
    const a = msg("image", 0, { texto: "Hilux 2020 U$S 30.000" });
    const b = msg("image", 2);
    const c = msg("image", 3);
    const [lote, ...resto] = agruparEnLotes([c, a, b]);
    expect(resto).toHaveLength(0);
    expect(lote).toMatchObject({ id: a.id, texto: "Hilux 2020 U$S 30.000", fotos: [a.id, b.id, c.id], fotosSinGuardar: [] });
    expect(lote?.recibidoEn).toBe(a.enviadoEn);
  });

  it("dos álbumes seguidos, cada uno con su texto, son dos lotes; el más nuevo primero", () => {
    const a1 = msg("image", 0, { texto: "Hilux" });
    const a2 = msg("image", 1);
    const b1 = msg("image", 20, { texto: "Gol Trend" });
    const b2 = msg("image", 21);
    const lotes = agruparEnLotes([a1, a2, b1, b2]);
    expect(lotes.map((l) => l.fotos)).toEqual([[b1.id, b2.id], [a1.id, a2.id]]);
    expect(lotes.map((l) => l.texto)).toEqual(["Gol Trend", "Hilux"]);
  });

  it("el texto escrito antes de las fotos queda con ellas", () => {
    const t = msg("text", 0, { texto: "Cronos 2022, 30 mil km" });
    const f1 = msg("image", 10);
    const f2 = msg("image", 11);
    expect(agruparEnLotes([t, f1, f2])).toEqual([
      expect.objectContaining({ id: f1.id, texto: "Cronos 2022, 30 mil km", fotos: [f1.id, f2.id] }),
    ]);
  });

  it("dos líneas de texto antes de las fotos se juntan", () => {
    const t1 = msg("text", 0, { texto: "Cronos 2022" });
    const t2 = msg("text", 5, { texto: "Precio $ 18.500.000" });
    const f = msg("image", 10);
    expect(agruparEnLotes([t1, t2, f])[0]?.texto).toBe("Cronos 2022\nPrecio $ 18.500.000");
  });

  it("el texto que llega después de las fotos sin texto todavía es de ese auto", () => {
    const f1 = msg("image", 0);
    const f2 = msg("image", 1);
    const t = msg("text", 30, { texto: "Es la Amarok V6" });
    expect(agruparEnLotes([f1, f2, t])).toEqual([expect.objectContaining({ fotos: [f1.id, f2.id], texto: "Es la Amarok V6" })]);
  });

  it("una pausa larga corta el lote aunque escriba la misma persona", () => {
    const a = msg("image", 0);
    const b = msg("image", PAUSA_ENTRE_AUTOS_MS / 1000 + 1);
    expect(agruparEnLotes([a, b]).map((l) => l.fotos)).toEqual([[b.id], [a.id]]);
  });

  it("justo en la pausa todavía es el mismo auto", () => {
    const a = msg("image", 0);
    const b = msg("image", PAUSA_ENTRE_AUTOS_MS / 1000);
    expect(agruparEnLotes([a, b])).toHaveLength(1);
  });

  it("si escribe otra persona, es otro lote", () => {
    const a = msg("image", 0);
    const b = msg("image", 1, { remitente: SOCIO });
    expect(agruparEnLotes([a, b]).map((l) => l.remitente.nombre)).toEqual(["Marta", "Carlos"]);
  });

  it("la charla sin fotos no aparece como lote", () => {
    const hola = msg("text", 0, { texto: "Buen día!" });
    const otra = msg("text", PAUSA_ENTRE_AUTOS_MS / 1000 + 60, { texto: "Mañana mando más" });
    expect(agruparEnLotes([hola, otra])).toEqual([]);
  });

  it("los textos vacíos se ignoran y no cortan el lote", () => {
    const a = msg("image", 0, { texto: "Hilux" });
    const vacio = msg("text", 1, { texto: "   " });
    const b = msg("image", 2);
    expect(agruparEnLotes([a, vacio, b])[0]?.fotos).toEqual([a.id, b.id]);
  });

  it("dice cuáles fotos el WhatsApp todavía no entregó", () => {
    const a = msg("image", 0, { guardada: false });
    const b = msg("image", 1);
    expect(agruparEnLotes([a, b])[0]?.fotosSinGuardar).toEqual([a.id]);
  });

  it("una fecha ilegible no rompe la agrupación", () => {
    const a = msg("image", 0);
    const rota = { ...msg("image", 1), enviadoEn: "no-es-fecha" };
    expect(agruparEnLotes([a, rota])[0]?.fotos).toEqual([a.id]);
  });

  it("dos autos mandados sin texto y sin pausa quedan juntos (la tela deja quitar fotos)", () => {
    const fotos = [msg("image", 0), msg("image", 1), msg("image", 2), msg("image", 3)];
    expect(agruparEnLotes(fotos)).toHaveLength(1);
  });
});

describe("lotesPendientes", () => {
  it("saca el lote con alguna foto ya cargada o descartada", () => {
    const a = msg("image", 0, { texto: "A" });
    const b = msg("image", 1);
    const c = msg("image", 20, { texto: "C" });
    const lotes = agruparEnLotes([a, b, c]);
    expect(lotesPendientes(lotes, new Set([b.id])).map((l) => l.id)).toEqual([c.id]);
    expect(lotesPendientes(lotes, new Set())).toHaveLength(2);
  });
});

describe("fotosParaCargar", () => {
  it("toma las primeras cinco, el tope de la lectura y de las fotos de la unidad", () => {
    expect(fotosParaCargar({ fotos: ["1", "2", "3", "4", "5", "6", "7"] })).toEqual(["1", "2", "3", "4", "5"]);
    expect(fotosParaCargar({ fotos: ["1"] })).toEqual(["1"]);
  });
});

describe("marcaDeLoteSchema", () => {
  const id = "3f2b8c1e-8d1a-4f7e-9a5b-2c6d7e8f9a0b";
  it("cargada exige la unidad; descartada no la acepta", () => {
    expect(marcaDeLoteSchema.safeParse({ destino: "cargada", mensajes: [id], producto_id: id }).success).toBe(true);
    expect(marcaDeLoteSchema.safeParse({ destino: "cargada", mensajes: [id] }).success).toBe(false);
    expect(marcaDeLoteSchema.safeParse({ destino: "descartada", mensajes: [id] }).success).toBe(true);
    expect(marcaDeLoteSchema.safeParse({ destino: "descartada", mensajes: [id], producto_id: id }).success).toBe(false);
  });

  it("sin fotos, con ids que no son uuid o con más de 30 fotos, se rechaza", () => {
    expect(marcaDeLoteSchema.safeParse({ destino: "descartada", mensajes: [] }).success).toBe(false);
    expect(marcaDeLoteSchema.safeParse({ destino: "descartada", mensajes: ["x"] }).success).toBe(false);
    expect(marcaDeLoteSchema.safeParse({ destino: "descartada", mensajes: Array(31).fill(id) }).success).toBe(false);
  });
});
