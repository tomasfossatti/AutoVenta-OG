import { describe, expect, it } from "vitest";

import { triggerConfigSchema } from "@/lib/followup/api-schemas";
import type { FlowGraph } from "@/lib/followup/graph-schema";
import { horizonteDoModeloMs, modeloPorId, toquesDoModelo } from "@/lib/followup/modelos";
import { traduzir } from "@/lib/i18n/dicionario";

/**
 * FORK AUTOVENTA: EL SEGUIMIENTO DEL INTERESADO SALE EN LOS DÍAS 1, 3, 7 Y 14.
 *
 * La cadencia es el modelo: si un cambio corre un día, la agencia le escribe
 * al cliente en un momento que nadie eligió. Acá se mide recorriendo el grafo
 * por el camino "sin respuesta", sumando lo que espera cada nodo.
 */
const DIA_MS = 86_400_000;
const modelo = modeloPorId("concesionaria-interesado-14-dias")!;

/** El día (desde el disparo, que ya es el día 1) en que sale cada mensaje, por el camino sin respuesta. */
function diasDeLosMensajes(grafo: FlowGraph): Array<{ id: string; dia: number; modo: string }> {
  const porId = new Map(grafo.nodes.map((n) => [n.id, n]));
  const siguiente = (id: string) => {
    const salidas = grafo.edges.filter((e) => e.source === id);
    return (
      salidas.find((e) => e.condition.type === "branch" && e.condition.branch_id === "no_reply") ??
      salidas.find((e) => e.condition.type === "always")
    )?.target;
  };
  const resultado: Array<{ id: string; dia: number; modo: string }> = [];
  let transcurrido = 0;
  let actual = grafo.nodes.find((n) => n.type === "trigger")?.id;
  while (actual) {
    const no = porId.get(actual)!;
    if (no.type === "action") resultado.push({ id: no.id, dia: 1 + transcurrido / DIA_MS, modo: no.config.mode });
    if (no.type === "match_reply") transcurrido += no.config.grace_timeout_ms;
    if (no.type === "end") break;
    actual = siguiente(actual);
  }
  return resultado;
}

describe("modelo de seguimiento del interesado (concesionaria)", () => {
  it("existe en el catálogo como modelo de concesionaria", () => {
    expect(modelo).toBeDefined();
    expect(modelo.nicho).toBe("concesionaria");
    expect(toquesDoModelo(modelo.grafo)).toBe(4);
  });

  it("los mensajes salen en los días 1, 3, 7 y 14, y los del medio los escribe la IA", () => {
    expect(diasDeLosMensajes(modelo.grafo)).toEqual([
      { id: "dia-1", dia: 1, modo: "text" },
      { id: "dia-3", dia: 3, modo: "ai_message" },
      { id: "dia-7", dia: 7, modo: "ai_message" },
      { id: "dia-14", dia: 14, modo: "text" },
    ]);
    // Después del día 14 espera dos días más la respuesta antes de cerrar.
    expect(horizonteDoModeloMs(modelo.grafo)).toBe(15 * DIA_MS);
  });

  it("la conversación que pasó a un vendedor sale del seguimiento", () => {
    expect(modelo.handoffPolicy).toBe("cancel");
  });

  it("dispara tras un día de silencio del cliente, solo si la agencia ya le contestó, y una sola vez", () => {
    const cfg = triggerConfigSchema.parse(modelo.gatilho({}));
    expect(cfg.kind).toBe("silence");
    expect(cfg.cancel_on_reply).toBe(true);
    if (cfg.kind !== "silence") return;
    expect(cfg.params.threshold_minutes).toBe(24 * 60);
    expect(cfg.params.exige_resposta_da_equipe).toBe(true);
    expect(cfg.params.max_enrollments_por_contato).toBe(1);
    // Al publicarlo no sale para todos los que están callados hace semanas.
    expect(cfg.params.max_silence_minutes).toBe(2 * 24 * 60);
  });

  it("el día 7 pide buscar por rango de precio y prohíbe ofrecer fuera del presupuesto", () => {
    const dia7 = modelo.grafo.nodes.find((n) => n.id === "dia-7");
    const hint = dia7?.type === "action" && dia7.config.mode === "ai_message" ? dia7.config.prompt_hint : "";
    expect(hint).toMatch(/precio_min, precio_max y moneda/);
    expect(hint).toMatch(/no\s+ofrezcas algo fuera del presupuesto/);
    expect(hint.length).toBeLessThanOrEqual(1000);
  });

  it("la galería lo muestra en español", () => {
    expect(traduzir(modelo.jornada, "es")).toBe("Interesado sin respuesta");
    expect(traduzir(modelo.resumo, "es")).toMatch(/consultó por un auto/);
    expect(traduzir(modelo.oQueDispara, "es")).toMatch(/Un día sin respuesta/);
  });
});
