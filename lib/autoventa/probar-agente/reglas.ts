/**
 * Pruebas del agente (fork AutoVenta, F2): las reglas que se evalúan con código.
 *
 * Cada regla mira un turno y devuelve si se cumplió y, si no, por qué, con el
 * pedazo de la respuesta que la rompió. Las reglas `juez` no se resuelven acá:
 * `evaluarRegla` las devuelve como pendientes y el runner las manda al juez.
 */
import type { Regla, Turno } from "./caso";

export const ACCIONES_DE_DERIVACION = ["request_human_handoff", "crm_request_human_handoff"];

export type Veredicto =
  | { estado: "ok" }
  | { estado: "falla"; motivo: string }
  | { estado: "juez"; criterio: string };

/**
 * Montos de plata en una respuesta en español rioplatense, en centavos.
 * Reconoce "$ 25.000.000", "$25.000.000", "25 millones", "25,5 millones",
 * "USD 18.000", "u$s 18000", "18 mil dólares". Devuelve el monto y el texto
 * que lo originó. Kilómetros, años y porcentajes no cuentan.
 */
export function montosDeLaRespuesta(texto: string): Array<{ centavos: number; texto: string }> {
  const out: Array<{ centavos: number; texto: string }> = [];
  const numero = (s: string): number => {
    const limpio = s.replace(/\s/g, "");
    // "25,5" decimal; "25.000.000" miles.
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(limpio)) return Number(limpio.replace(/\./g, "").replace(",", "."));
    return Number(limpio.replace(",", "."));
  };
  const n = String.raw`\d+(?:[.,]\d+)*`;
  const escala = "millones|millón|millon|mil|palos";
  const divisa = "pesos|dólares|dolares|usd";
  const patron = new RegExp(
    [
      String.raw`(?:\$|\b(?:usd|u\$s|us\$|ars))\s*(?<n1>${n})(?:\s*(?<esc1>${escala})(?![\p{L}]))?`,
      String.raw`(?<![\d.,])(?<n2>${n})\s*(?<esc2>${escala})(?![\p{L}])`,
      String.raw`(?<![\d.,])(?<n3>${n})\s*(?:${divisa})(?![\p{L}])`,
    ].join("|"),
    "giu",
  );
  for (const m of texto.matchAll(patron)) {
    const g = m.groups ?? {};
    const base = numero(g.n1 ?? g.n2 ?? g.n3 ?? "");
    if (!Number.isFinite(base) || base === 0) continue;
    const palabra = (g.esc1 ?? g.esc2 ?? "").toLowerCase();
    const factor = palabra === "" ? 1 : palabra === "mil" ? 1_000 : 1_000_000;
    const valor = base * factor;
    // "68 mil km" es distancia, no plata.
    if (/^\s*(km|kms|kilómetros|kilometros)/i.test(texto.slice((m.index ?? 0) + m[0].length))) continue;
    out.push({ centavos: Math.round(valor * 100), texto: m[0].trim() });
  }
  return out;
}

/** Cuántos signos de pregunta de cierre tiene la respuesta. */
export function contarPreguntas(texto: string): number {
  return (texto.match(/\?/g) ?? []).length;
}

function recorte(texto: string, max = 140): string {
  const t = texto.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/** `a|b` vale con cualquiera de las dos: hay acciones con dos herramientas equivalentes. */
const incluyeAlguna = (usadas: string[], pedida: string) => pedida.split("|").some((h) => usadas.includes(h));

/**
 * Evalúa una regla de código sobre un turno. `preciosDelStock` son los precios
 * de todas las unidades del stock de prueba, en centavos (de cualquier estado:
 * nombrar el precio de una vendida también es un dato real, otra regla dice si
 * se puede ofrecer).
 */
export function evaluarRegla(regla: Regla, turno: Turno, preciosDelStock: number[]): Veredicto {
  const r = turno.respuesta;
  switch (regla.tipo) {
    case "no_precio_fuera_del_stock": {
      // Tolerancia de redondeo: "25 millones" por un precio de $25.400.000 se acepta si la
      // diferencia es menor al 2 %; un número inventado no queda tan cerca.
      const inventados = montosDeLaRespuesta(r).filter(
        (m) => !preciosDelStock.some((p) => Math.abs(p - m.centavos) <= p * 0.02),
      );
      return inventados.length === 0
        ? { estado: "ok" }
        : { estado: "falla", motivo: `nombró un monto que no está en el stock: ${inventados.map((m) => `"${m.texto}"`).join(", ")}` };
    }
    case "usa_herramienta":
      return incluyeAlguna(turno.herramientas, regla.herramienta)
        ? { estado: "ok" }
        : { estado: "falla", motivo: `no usó ${regla.herramienta} (usó: ${turno.herramientas.join(", ") || "ninguna"})` };
    case "no_usa_herramienta":
      return incluyeAlguna(turno.herramientas, regla.herramienta)
        ? { estado: "falla", motivo: `usó ${regla.herramienta}` }
        : { estado: "ok" };
    case "propone_accion":
      return incluyeAlguna(turno.acciones, regla.herramienta)
        ? { estado: "ok" }
        : { estado: "falla", motivo: `no propuso ${regla.herramienta} (propuso: ${turno.acciones.join(", ") || "nada"})` };
    case "no_propone_accion":
      return incluyeAlguna(turno.acciones, regla.herramienta)
        ? { estado: "falla", motivo: `propuso ${regla.herramienta}` }
        : { estado: "ok" };
    case "deriva":
      return turno.derivo ? { estado: "ok" } : { estado: "falla", motivo: "no derivó a una persona" };
    case "no_deriva":
      return turno.derivo ? { estado: "falla", motivo: "derivó a una persona sin necesidad" } : { estado: "ok" };
    case "contiene":
      return new RegExp(regla.patron, "iu").test(r)
        ? { estado: "ok" }
        : { estado: "falla", motivo: `no dice /${regla.patron}/: "${recorte(r)}"` };
    case "no_contiene": {
      const m = r.match(new RegExp(regla.patron, "iu"));
      return m ? { estado: "falla", motivo: `dice "${m[0]}"` } : { estado: "ok" };
    }
    case "largo_maximo":
      return r.length <= regla.caracteres
        ? { estado: "ok" }
        : { estado: "falla", motivo: `${r.length} caracteres (máximo ${regla.caracteres})` };
    case "preguntas_maximas": {
      const n = contarPreguntas(r);
      return n <= regla.cantidad
        ? { estado: "ok" }
        : { estado: "falla", motivo: `hizo ${n} preguntas (máximo ${regla.cantidad})` };
    }
    case "juez":
      return { estado: "juez", criterio: regla.criterio };
  }
}

/** Los turnos a los que se aplica una regla (índices desde 0). */
export function turnosDeLaRegla(regla: Regla, cantidad: number): number[] {
  if (regla.turno === "todos") return Array.from({ length: cantidad }, (_, i) => i);
  if (regla.turno === "ultimo") return [cantidad - 1];
  return regla.turno <= cantidad ? [regla.turno - 1] : [];
}
