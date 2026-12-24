/**
 * CADA MINUTO: LAS PIEZAS DE LAS UNIDADES NUEVAS Y LO QUE SALE EN INSTAGRAM
 * (fork AutoVenta, F4, migración 9918).
 *
 * Mira el stock dos veces por minuto, para que una unidad recién cargada tenga
 * su borrador antes de que pase uno. Dos pasadas que se pisan no hacen nada dos
 * veces: cada unidad y cada envío se reservan en la base antes de empezar.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { conexionDe } from "@/lib/autoventa/contenido/servidor";
import { agenciasConFicha } from "@/lib/autoventa/ficha";
import { programarAprobadas, seguirProgramadas } from "@/lib/autoventa/piezas/publicar";
import { borradoresDeUnidadesNuevas } from "@/lib/autoventa/piezas/unidad-nueva";
import { getSkillsPool } from "@/lib/ai/skills/db";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { fusoUtilizavel } from "@/lib/tempo/fusos";

export const dynamic = "force-dynamic";
export const maxDuration = 110;

const MITAD_DE_MINUTO = 30_000;
/** Agencias a la vez, y unidades por agencia en cada vuelta: dibujar usa memoria. */
const A_LA_VEZ = 3;
const POR_AGENCIA = 2;

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });
  const admin = createAdminClient();
  const deps = { pool: getSkillsPool(), admin };

  const borradores = async (): Promise<number> => {
    const [agencias, config] = await Promise.all([
      agenciasConFicha(admin),
      admin.from("autoventa_publicacion").select("organization_id").eq("borradores", false),
    ]);
    if (!agencias || config.error) {
      logger.error("[autoventa-publicaciones] agencias no leídas", { requestId });
      return 0;
    }
    const sin = new Set((config.data ?? []).map((c) => c.organization_id));
    const activas = agencias.filter((a) => !sin.has(a.id));
    let hechas = 0;
    for (let i = 0; i < activas.length; i += A_LA_VEZ) {
      const r = await Promise.all(
        activas.slice(i, i + A_LA_VEZ).map((a) =>
          borradoresDeUnidadesNuevas(conexionDe(a.id), admin, { huso: fusoUtilizavel(a.timezone), cuantas: POR_AGENCIA }).catch((err) => {
            logger.error("[autoventa-publicaciones] agencia salteada", {
              requestId,
              organizationId: a.id,
              error: err instanceof Error ? err.message : String(err),
            });
            return 0;
          }),
        ),
      );
      hechas += r.reduce((x, y) => x + y, 0);
    }
    return hechas;
  };

  try {
    const [seguidas, programadas, primera] = await Promise.all([seguirProgramadas(deps), programarAprobadas(deps), borradores()]);
    await new Promise((r) => setTimeout(r, MITAD_DE_MINUTO));
    const segunda = await borradores();
    return ok({ seguidas, programadas, borradores: primera + segunda }, { requestId });
  } catch (err) {
    logger.error("[autoventa-publicaciones] pasada cortada", { requestId, error: err instanceof Error ? err.message : String(err) });
    return fail("internal_error", "No se pudo completar la pasada.", 500, { requestId });
  }
}

export const GET = handle;
export const POST = handle;
