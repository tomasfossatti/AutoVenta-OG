import { describe, expect, it } from "vitest";
import { z } from "zod";

import { allTools } from "@/lib/mcp/tools";

/**
 * FORK AUTOVENTA. `GET /api/v1/mcp/tools` describe la entrada de cada herramienta en
 * JSON Schema para la pantalla de capacidades del agente. Una sola que no se pueda
 * describir (un `.transform()` en su shape) da 500 y deja sin lista a todas: pasó con
 * la moneda de `crm_search_products`. Misma conversión y mismo target que la ruta.
 */
describe("la pantalla de capacidades puede listar todas las herramientas", () => {
  it("ninguna herramienta rompe la conversión a JSON Schema", () => {
    expect(allTools.length).toBeGreaterThan(50);
    const rotas = allTools.flatMap((t) => {
      try {
        z.toJSONSchema(z.object(t.inputSchema ?? {}), { target: "openapi-3.0" });
        return [];
      } catch (e) {
        return [`${t.name}: ${e instanceof Error ? e.message : String(e)}`];
      }
    });
    expect(rotas).toEqual([]);
  });
});
