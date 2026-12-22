import * as fs from "node:fs";
import * as path from "node:path";

import { describe, expect, it } from "vitest";

import { borrador, limpiar, quedaAlgo } from "../../../scripts/autoventa/probar-agente/anonimizar";
import { esquemaCaso } from "./caso";

/** Todos los datos de este archivo son inventados. */
describe("limpiar", () => {
  it.each([
    ["mi cel es 299 555-0123", "mi cel es [numero]"],
    ["+54 9 299 5550123 llamame", "[numero] llamame"],
    ["dni 12.345.678", "dni [numero]"],
    ["la patente es AB 123 CD", "la patente es [patente]"],
    ["patente abc123", "patente [patente]"],
    ["escribime a pepe@ejemplo.com", "escribime a [correo]"],
    ["mirá https://ejemplo.com/aviso/1", "mirá [link]"],
    ["soy Ernestina Quiroga, consulto por el Gol", "soy [nombre], consulto por el Gol"],
    ["me llamo ernestina", "me llamo [nombre]"],
    ["hola lucas como va", "hola [nombre] como va"],
    ["le aviso a Zunilda después", "le aviso a [nombre] después"],
    ["dale\nQuiroga Zunilda\nes mi nombre", "dale\n[nombre]\nes mi nombre"],
    ["vivo en calle Falsa 123", "vivo en [direccion]"],
  ])("%s", (sucio, limpio) => expect(limpiar(sucio, [])).toBe(limpio));

  it("tacha los nombres que conoce la base, también en minúscula", () => {
    expect(limpiar("dice quiroga que sí", ["Ernestina Quiroga"])).toBe("dice [nombre] que sí");
  });

  it("deja lo que hace falta para el caso", () => {
    const t = "Hola, tengo una Toyota Hilux SRV 2015 con 130.000 km. La toman por $ 25.500.000?";
    expect(limpiar(t, ["Ernestina Quiroga"])).toBe(t);
  });
});

describe("borrador", () => {
  it("junta mensajes seguidos y descarta lo que no habla de autos", () => {
    const m = (entra: boolean, texto: string) => ({ entra, texto });
    expect(borrador({ canal: "whatsapp", nombres: [], mensajes: [m(true, "hola"), m(true, "precio del gol?"), m(false, "x"), m(true, "dale")] }, 3)).toEqual({
      id: "real-03",
      canal: "whatsapp",
      mensajes: ["hola\nprecio del gol?", "dale"],
    });
    expect(borrador({ canal: "whatsapp", nombres: [], mensajes: [m(true, "feliz cumple")] }, 1)).toBeNull();
  });
});

describe("los casos del repo", () => {
  const dir = path.join(process.cwd(), "tests/autoventa-agente/casos");
  const archivos = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));

  it.each(archivos)("%s es válido, se llama como su id y no tiene datos personales", (f) => {
    const caso = esquemaCaso.parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
    expect(`${caso.id}.json`).toBe(f);
    for (const m of caso.mensajes) {
      expect(quedaAlgo(m)).toBe(false);
      expect(limpiar(m, [])).toBe(m);
    }
  });
});
