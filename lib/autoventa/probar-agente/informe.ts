/**
 * Pruebas del agente (fork AutoVenta, F2): el resultado de una corrida, el
 * informe legible y la comparación con la corrida anterior.
 */
import type { Turno } from "./caso";

export interface ResultadoDeRegla {
  descripcion: string;
  turno: number;
  estado: "ok" | "falla" | "sin_evaluar";
  motivo?: string;
}

export interface ResultadoDeCaso {
  id: string;
  titulo: string;
  aprobado: boolean;
  turnos: Turno[];
  reglas: ResultadoDeRegla[];
}

export interface Corrida {
  fecha: string;
  /** Versión del agente probada y un resumen del prompt (para saber qué se probó). */
  agente: { versionId: string; huellaDelPrompt: string };
  casos: ResultadoDeCaso[];
  costo: { tokensEntrada: number; tokensSalida: number; centavos: number; juezCentavos: number };
}

export interface Comparacion {
  empeoraron: string[];
  mejoraron: string[];
  nuevos: string[];
}

export function comparar(actual: Corrida, anterior: Corrida | null): Comparacion {
  if (!anterior) return { empeoraron: [], mejoraron: [], nuevos: [] };
  const antes = new Map(anterior.casos.map((c) => [c.id, c.aprobado]));
  const out: Comparacion = { empeoraron: [], mejoraron: [], nuevos: [] };
  for (const c of actual.casos) {
    if (!antes.has(c.id)) out.nuevos.push(c.id);
    else if (antes.get(c.id) && !c.aprobado) out.empeoraron.push(c.id);
    else if (!antes.get(c.id) && c.aprobado) out.mejoraron.push(c.id);
  }
  return out;
}

const usd = (centavos: number) => `USD ${(centavos / 100).toFixed(2)}`;
const cita = (t: string) => t.replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");

export function informe(corrida: Corrida, comparacion: Comparacion, anterior: Corrida | null): string {
  const aprobados = corrida.casos.filter((c) => c.aprobado).length;
  const total = corrida.casos.length;
  const sinEvaluar = corrida.casos.flatMap((c) => c.reglas).filter((r) => r.estado === "sin_evaluar").length;
  const turnos = corrida.casos.reduce((n, c) => n + c.turnos.length, 0);
  const lineas: string[] = [
    `# Pruebas del agente · ${corrida.fecha}`,
    "",
    `**${aprobados} de ${total} casos aprobados.**`,
    "",
    `- Versión del agente: \`${corrida.agente.versionId}\` (prompt ${corrida.agente.huellaDelPrompt})`,
    `- Turnos del agente: ${turnos}`,
    `- Costo del agente: ${usd(corrida.costo.centavos)} (${corrida.costo.tokensEntrada.toLocaleString("es-AR")} tokens enviados, ${corrida.costo.tokensSalida.toLocaleString("es-AR")} recibidos)`,
    `- Costo del juez: ${usd(corrida.costo.juezCentavos)}`,
    `- Total: **${usd(corrida.costo.centavos + corrida.costo.juezCentavos)}**`,
  ];
  if (sinEvaluar) lineas.push(`- ⚠️ ${sinEvaluar} reglas de juez sin evaluar (falta la clave del juez).`);

  lineas.push("", "## Contra la corrida anterior", "");
  if (!anterior) lineas.push("Es la primera corrida: no hay con qué comparar.");
  else {
    lineas.push(`Anterior: ${anterior.fecha}, ${anterior.casos.filter((c) => c.aprobado).length} de ${anterior.casos.length} aprobados.`, "");
    lineas.push(comparacion.empeoraron.length ? `- **Empeoraron:** ${comparacion.empeoraron.join(", ")}` : "- Ningún caso empeoró.");
    if (comparacion.mejoraron.length) lineas.push(`- Mejoraron: ${comparacion.mejoraron.join(", ")}`);
    if (comparacion.nuevos.length) lineas.push(`- Nuevos: ${comparacion.nuevos.join(", ")}`);
  }

  lineas.push("", "## Casos", "", "| Caso | Resultado | Motivo |", "|---|---|---|");
  for (const c of corrida.casos) {
    const fallas = c.reglas.filter((r) => r.estado === "falla");
    const error = c.turnos.find((t) => t.error)?.error;
    const motivo = error ? `error: ${error}` : fallas.map((f) => `${f.descripcion} (turno ${f.turno}): ${f.motivo}`).join("; ");
    lineas.push(`| ${c.id} | ${c.aprobado ? "✅" : "❌"} | ${cita(motivo)} |`);
  }

  const fallados = corrida.casos.filter((c) => !c.aprobado);
  if (fallados.length) {
    lineas.push("", "## Conversaciones de los casos fallados", "");
    for (const c of fallados) {
      lineas.push(`### ${c.id} · ${c.titulo}`, "");
      c.turnos.forEach((t, i) => {
        lineas.push(`**Interesado (${i + 1}):** ${cita(t.mensaje)}`, "");
        lineas.push(`**Agente:** ${t.error ? `_error: ${t.error}_` : cita(t.respuesta) || "_(sin respuesta)_"}`, "");
        const extra = [
          t.herramientas.length ? `herramientas: ${t.herramientas.join(", ")}` : "",
          t.acciones.length ? `acciones: ${t.acciones.join(", ")}` : "",
        ].filter(Boolean);
        if (extra.length) lineas.push(`_${extra.join(" · ")}_`, "");
      });
    }
  }
  return `${lineas.join("\n")}\n`;
}
