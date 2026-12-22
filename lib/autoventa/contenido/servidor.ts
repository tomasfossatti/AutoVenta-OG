/** Lo que comparten las rutas y el cron del calendario de contenido (fork AutoVenta, F3). */
import { llmEdgeConfigFromEnv } from "@/lib/agent-engine/edge/llm/credentials";
import { loadEnv } from "@/lib/agent-engine/env";
import { getSkillsPool } from "@/lib/ai/skills/db";
import { createAdminClient } from "@/lib/supabase/admin";
import { fusoUtilizavel } from "@/lib/tempo/fusos";

import type { Conexion } from "./redactar";

/**
 * `loadEnv` y no `@/lib/env`: es el que declara `DEEPSEEK_THINKING`. Sin él, el
 * razonamiento de DeepSeek queda prendido y se come el tope de salida.
 */
export function conexionDe(organizationId: string): Conexion {
  return { pool: getSkillsPool(), cfg: llmEdgeConfigFromEnv(loadEnv()), tenantId: organizationId };
}

export async function husoDe(organizationId: string): Promise<string> {
  const { data } = await createAdminClient().from("organizations").select("timezone").eq("id", organizationId).maybeSingle();
  return fusoUtilizavel((data as { timezone: string | null } | null)?.timezone);
}
