/**
 * CARGA DESDE FOTOS — la llamada al modelo (servidor). Fork AutoVenta.
 *
 * Pasa por `runModelCall`, la misma puerta de todo el producto: ahí se resuelve
 * el modelo que la organización eligió para este punto en IA › Proveedores, se
 * aplica el tope de gasto del mes y la llamada queda en Ejecuciones con su
 * costo. Una llamada por afuera de esa puerta sería gasto que nadie ve.
 *
 * Antes de mandar las fotos se pregunta si el modelo que va a recibirlas lee
 * imágenes. DeepSeek, el modelo barato del stack, no las lee: sin esta pregunta
 * la persona vería un error del proveedor en vez de "elegí un modelo que lea
 * fotos", que es lo único que tiene que hacer.
 */
import { tool, type ModelMessage } from "ai";
import type pg from "pg";

import { bindingOuNulo } from "@/lib/agent-engine/edge/llm/binding-do-ponto";
import { LlmNotConfiguredError, type LlmEdgeConfig } from "@/lib/agent-engine/edge/llm/credentials";
import { LlmBudgetExceededError, runModelCall } from "@/lib/agent-engine/edge/llm/run-model-call";
import { visaoEmVigor } from "@/lib/ai/pontos/capacidade-em-vigor";
import { logger } from "@/lib/logger";

import {
  borradorDeLaLectura,
  instruccionesDeLectura,
  lecturaDelModeloSchema,
  PONTO_FICHA_DESDE_FOTOS,
  TEXTO_MAXIMO,
  type BorradorDeUnidad,
} from "./carga-desde-fotos";

export interface FotoParaLeer {
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png";
}

export type MotivoSinLectura =
  /** La organización no tiene IA configurada (ni chave propia ni de la instalación). */
  | "sin_ia"
  /** El modelo que recibiría las fotos no lee imágenes, o no se sabe si las lee. */
  | "sin_vision"
  /** El tope de gasto del mes ya se alcanzó. */
  | "sin_presupuesto"
  /** El modelo respondió, pero sin la propuesta. */
  | "no_leyo"
  /** El proveedor falló (red, clave inválida, modelo caído). */
  | "fallo";

export type ResultadoDeLaLectura =
  | { ok: true; borrador: BorradorDeUnidad }
  | { ok: false; motivo: MotivoSinLectura; modelo?: string };

/**
 * El modelo que va a recibir las fotos: el elegido para el punto o el de la
 * organización. Se lee SIN resolver la clave: si ese modelo no ve imágenes, la
 * persona igual tiene que elegir otro (y cargar su clave en el mismo panel), así
 * que pedir la clave del que no sirve solo cambiaría el aviso por uno peor.
 * El proveedor por defecto es el mismo que `resolveOrgLlmConfig` asume.
 */
async function modeloQueRecibe(pool: pg.Pool, tenantId: string): Promise<{ provider: string; modelo: string } | null> {
  const binding = await bindingOuNulo(pool, tenantId, PONTO_FICHA_DESDE_FOTOS, logger);
  if (binding) return { provider: binding.provider, modelo: binding.model_id };
  const { rows } = await pool.query<{ provider: string | null; modelo: string | null }>(
    `select settings->'llm'->>'provider' as provider, settings->'llm'->>'default_model' as modelo
       from organizations where id = $1`,
    [tenantId],
  );
  const fila = rows[0];
  return fila?.modelo ? { provider: fila.provider || "anthropic", modelo: fila.modelo } : null;
}

export async function leerFotosDelAuto(input: {
  pool: pg.Pool;
  cfg: LlmEdgeConfig;
  tenantId: string;
  fotos: readonly FotoParaLeer[];
  texto: string;
}): Promise<ResultadoDeLaLectura> {
  const destino = await modeloQueRecibe(input.pool, input.tenantId);
  if (!destino) return { ok: false, motivo: "sin_ia" };

  const visao = await visaoEmVigor({
    provider: destino.provider,
    modelId: destino.modelo,
    catalogo: async () => {
      const { rows } = await input.pool.query<{ supports_vision: boolean | null }>(
        `select supports_vision from ai_models
          where provider = $1 and model_id = $2 and deprecated_at is null
          limit 1`,
        [destino.provider, destino.modelo],
      );
      return rows[0]?.supports_vision ?? null;
    },
  });
  if (!visao.enxerga) return { ok: false, motivo: "sin_vision", modelo: destino.modelo };

  const texto = input.texto.trim().slice(0, TEXTO_MAXIMO);
  const messages: ModelMessage[] = [
    {
      role: "user",
      content: [
        {
          type: "text",
          text: texto
            ? `Texto que vino con las fotos:\n${texto}\n\nLlamá a proponer_unidad con los datos de la unidad.`
            : "Llamá a proponer_unidad con los datos de la unidad.",
        },
        // AI SDK: la imagen va como `file` con `mediaType` (el `image` part es obsoleto).
        ...input.fotos.map((f) => ({ type: "file" as const, data: f.bytes, mediaType: f.mime })),
      ],
    },
  ];

  try {
    const { result } = await runModelCall(input.pool, input.cfg, {
      tenantId: input.tenantId,
      purpose: "autoventa_ficha_desde_fotos",
      system: instruccionesDeLectura(),
      messages,
      tools: {
        proponer_unidad: tool({ inputSchema: lecturaDelModeloSchema, execute: async (args) => args }),
      },
    });
    const llamada = result.toolCalls?.find((c: { toolName: string }) => c.toolName === "proponer_unidad");
    const borrador = llamada ? borradorDeLaLectura((llamada as { input: unknown }).input) : null;
    return borrador ? { ok: true, borrador } : { ok: false, motivo: "no_leyo", modelo: destino.modelo };
  } catch (err) {
    if (err instanceof LlmBudgetExceededError) return { ok: false, motivo: "sin_presupuesto" };
    if (err instanceof LlmNotConfiguredError) return { ok: false, motivo: "sin_ia" };
    // El detalle técnico queda en el log y en Ejecuciones (`llm_calls`); la
    // pantalla recibe un motivo que la persona entiende.
    logger.warn("[autoventa] la lectura de fotos falló", {
      organization_id: input.tenantId,
      provider: destino.provider,
      model: destino.modelo,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, motivo: "fallo", modelo: destino.modelo };
  }
}
