"use server";

/**
 * Cierra el paso "Tu marca" del alta (fork AutoVenta). Los datos ya los guardó
 * `/api/v1/autoventa/marca`; acá solo queda anotado que el paso se encaró, para
 * que el alta siga con el próximo.
 */
import { redirect } from "next/navigation";

import { audit } from "@/lib/audit";
import { requireOnboardingCtx, patchOnboardingState } from "./_shared";

export async function marcarMarca(salteada: boolean): Promise<void> {
  const ctx = await requireOnboardingCtx();
  await patchOnboardingState(ctx.orgId, { marca: salteada === true ? { skipped: true } : {} });
  await audit({
    action: salteada === true ? "onboarding.marca_skipped" : "onboarding.marca_configured",
    actorUserId: ctx.userId,
    organizationId: ctx.orgId,
  });
  redirect("/onboarding");
}
