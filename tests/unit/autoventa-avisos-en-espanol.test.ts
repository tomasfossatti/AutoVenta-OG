import { describe, expect, it } from "vitest";

import { avisarJanelaFechada } from "@/lib/agent-engine/pacing/aviso-de-janela";
import { avisoDaConexao, type SaudeObservada } from "@/lib/channels/health";
import { DETALHE_CREDENCIAL_RECUSADA } from "@/lib/channels/health";
import { traducirAviso, traducirAvisos } from "@/lib/i18n/autoventa-avisos";

/** Marcas de portugués que no aparecen en el español de la Central. */
const PORTUGUES = /\b(não|nenhuma|está|conexão|fora do ar|preso|janela|fuso|quem|abertura|desligado|precisa|religar)\b/i;

function sinPortugues(texto: string | null): void {
  expect(texto).not.toBeNull();
  expect(texto, `quedó en portugués: ${texto}`).not.toMatch(PORTUGUES);
}

describe("avisos de la Central en español al leerlos", () => {
  it("la clave rechazada conserva el nombre de la variable del .env", () => {
    const aviso = avisoDaConexao({ reachable: false, status: null, detail: DETALHE_CREDENCIAL_RECUSADA }, "Ventas Abba");
    const cuerpo = aviso?.body ?? "";
    const variable = /conferir a (\S+) do \.env/.exec(cuerpo)?.[1];
    expect(variable).toBeTruthy();
    expect(traducirAviso(cuerpo, "es")).toContain(`revisar la ${variable} del .env`);
  });

  it("cubre todos los avisos de conexión caída que arma el generador real", () => {
    const casos: SaudeObservada[] = [
      { reachable: true, status: "FAILED", detail: null },
      { reachable: true, status: "STOPPED", detail: null },
      { reachable: true, status: "SCAN_QR_CODE", detail: null },
      { reachable: true, status: "STARTING", detail: null, segundosNoStatus: 86_400 },
      { reachable: true, status: "STARTING", detail: null, segundosNoStatus: 86_400, restartsEsgotados: true },
      { reachable: false, status: null, detail: DETALHE_CREDENCIAL_RECUSADA },
    ];
    for (const saude of casos) {
      const aviso = avisoDaConexao(saude, "Ventas Abba");
      expect(aviso, JSON.stringify(saude)).not.toBeNull();
      sinPortugues(traducirAviso(aviso!.title, "es"));
      sinPortugues(traducirAviso(aviso!.body, "es"));
      expect(traducirAviso(aviso!.title, "es")).toContain('"Ventas Abba"');
    }
  });

  it("traduce el caso medido en producción", () => {
    expect(traducirAviso('WhatsApp "5492996062655" fora do ar (FAILED)', "es")).toBe(
      'WhatsApp "5492996062655" sin conexión (FAILED)',
    );
  });

  it("cubre los dos avisos de ventana de envío cerrada que arma el generador real", async () => {
    for (const domingoDesligado of [false, true]) {
      const params: unknown[][] = [];
      const db = { query: async (_sql: string, p: unknown[]) => (params.push(p), { rowCount: 1, rows: [] }) };
      await avisarJanelaFechada(db as never, {
        tenantId: "t",
        channelSessionId: "c",
        abertura: new Date("2026-12-21T10:00:00Z"),
        janela: "7h-22h",
        timezone: "America/Argentina/Buenos_Aires",
        domingoDesligado,
      });
      const [, title, body] = params[0] as [string, string, string];
      sinPortugues(traducirAviso(title, "es"));
      sinPortugues(traducirAviso(body, "es"));
      expect(traducirAviso(body, "es")).toContain("7h-22h");
    }
  });

  it("no toca nada fuera del español ni lo que no reconoce", () => {
    expect(traducirAviso("WhatsApp \"x\" fora do ar (FAILED)", "pt-BR")).toBe("WhatsApp \"x\" fora do ar (FAILED)");
    expect(traducirAviso("Número nuevo en espera de liberación (go-live)", "es")).toBe(
      "Número nuevo en espera de liberación (go-live)",
    );
    expect(traducirAviso(null, "es")).toBeNull();
    const [item] = traducirAvisos([{ id: "1", title: "A recuperação não foi iniciada", body: null }], "es");
    expect(item).toEqual({ id: "1", title: "La recuperación no se inició", body: null });
  });
});
