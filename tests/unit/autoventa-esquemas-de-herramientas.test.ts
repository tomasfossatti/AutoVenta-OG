import { describe, expect, it } from "vitest";
import { z } from "zod";

import { allTools } from "@/lib/mcp/tools";

/**
 * FORK AUTOVENTA: TODA HERRAMIENTA SE PUEDE PUBLICAR COMO JSON SCHEMA.
 *
 * `GET /api/v1/mcp/tools` convierte la entrada de todas las herramientas en una
 * sola respuesta. Una sola que Zod no pueda representar (un `.transform()`, por
 * ejemplo) la hace responder 500, y la pantalla del agente se queda sin
 * capacidades. La conversión de acá usa las mismas opciones que la ruta.
 */
describe("esquemas de las herramientas", () => {
  it("todas se convierten a JSON Schema", () => {
    expect(allTools.length).toBeGreaterThan(0);
    const fallan = allTools.flatMap((tool) => {
      try {
        z.toJSONSchema(z.object(tool.inputSchema ?? {}), { target: "openapi-3.0" });
        return [];
      } catch (err) {
        return [`${tool.name}: ${err instanceof Error ? err.message : String(err)}`];
      }
    });
    expect(fallan).toEqual([]);
  });
});
