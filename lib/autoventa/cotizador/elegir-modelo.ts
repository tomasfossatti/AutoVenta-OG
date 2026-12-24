/**
 * Qué modelo de la financiera es la unidad del stock — fork AutoVenta.
 *
 * Cotizar otro auto es peor que no cotizar. Solo se elige cuando la marca
 * coincide y hay un único candidato: primero por las mismas palabras, y si no,
 * por ser el único que contiene todas las del stock.
 */
import type { Modelo } from "./fuente";

function palabras(texto: string): Set<string> {
  return new Set(
    texto
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toUpperCase()
      // "L/26" es el año de la lista de la financiera, no parte de la versión.
      .replace(/\bL\/\d{2}\b/g, " ")
      .split(/[^A-Z0-9.]+/)
      .filter(Boolean),
  );
}

const contiene = (mayor: Set<string>, menor: Set<string>) => [...menor].every((p) => mayor.has(p));

export function elegirModelo(
  modelos: readonly Modelo[],
  unidad: { marca: string; modelo: string; version: string },
): Modelo | null {
  const marca = palabras(unidad.marca);
  const buscado = palabras(`${unidad.modelo} ${unidad.version}`);
  if (marca.size === 0 || palabras(unidad.modelo).size === 0 || palabras(unidad.version).size === 0) return null;

  const candidatos = modelos.filter(
    (m) => contiene(palabras(m.marca), marca) && contiene(palabras(m.descripcion), buscado),
  );
  const exactos = candidatos.filter((m) => palabras(m.descripcion).size === buscado.size);
  if (exactos.length === 1) return exactos[0]!;
  return exactos.length === 0 && candidatos.length === 1 ? candidatos[0]! : null;
}
