/**
 * EL CONTENIDO DE LA SEMANA QUE VIENE, EL DOMINGO A LA TARDE (fork AutoVenta, F3).
 *
 * El scheduler llama cada 15 minutos los domingos de 20 a 22:45 UTC (17 a 19:45
 * en Argentina). Cada pasada genera para unas pocas agencias en paralelo; las
 * demás siguen en la próxima. La agencia con la ficha incompleta se saltea sin
 * gastar IA, y `autoventa_contenido_semanas` impide generar dos veces y corta
 * al segundo intento fallido.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { esMomentoDelCron, semanasDe } from "@/lib/autoventa/contenido/reglas";
import { generarSemana } from "@/lib/autoventa/contenido/semana";
import { conexionDe } from "@/lib/autoventa/contenido/servidor";
import { agenciasConFicha } from "@/lib/autoventa/ficha";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { fusoUtilizavel } from "@/lib/tempo/fusos";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Agencias que escriben a la vez en una pasada. */
const POR_PASADA = 4;

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });

  const admin = createAdminClient();
  const ahora = new Date();
  // Solo las que tienen ficha: sin ella no hay nada para escribir.
  const conFicha = await agenciasConFicha(admin);
  if (!conFicha) {
    logger.error("[autoventa-contenido-semanal] agencias no leídas", { requestId });
    return fail("internal_error", "No se pudieron leer las agencias.", 500, { requestId });
  }
  const agencias = conFicha
    .map((a) => ({ id: a.id, huso: fusoUtilizavel(a.timezone) }))
    .filter((a) => esMomentoDelCron(ahora, a.huso));

  const desenlaces: Record<string, number> = {};
  let generadas = 0;
  let escribieron = 0;
  for (let i = 0; i < agencias.length && escribieron < POR_PASADA; i += POR_PASADA) {
    await Promise.all(
      agencias.slice(i, i + POR_PASADA).map(async (a) => {
        const semana = semanasDe(ahora, a.huso).proxima;
        let clave: string;
        try {
          const r = await generarSemana(conexionDe(a.id), admin, { semana, huso: a.huso, origen: "cron", ahora });
          clave = r.ok ? "generada" : r.motivo;
          if (r.ok || r.motivo === "fallo") escribieron += 1;
          if (r.ok) {
            generadas += 1;
            void audit({
              action: "autoventa_contenido.week_generated",
              actorUserId: null,
              bypassedRls: true,
              organizationId: a.id,
              resourceType: "autoventa_contenido_semanas",
              resourceId: null,
              requestId,
              metadata: { semana, creadas: r.creadas, origen: "cron" },
            });
          }
        } catch (err) {
          clave = "error";
          logger.error("[autoventa-contenido-semanal] agencia salteada", {
            requestId,
            organizationId: a.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
        desenlaces[clave] = (desenlaces[clave] ?? 0) + 1;
      }),
    );
  }
  return ok({ agencias: agencias.length, generadas, desenlaces }, { requestId });
}

export const GET = handle;
export const POST = handle;
