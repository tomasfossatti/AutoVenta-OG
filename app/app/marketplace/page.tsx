/**
 * Marketplace: qué publicar, qué está publicado y qué dar de baja en Facebook
 * (fork AutoVenta, migración 9918). Desde vendedor; las rutas lo vuelven a exigir.
 */
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";

import { ColaDeMarketplace } from "./_components/ColaDeMarketplace";

export const metadata: Metadata = { title: "Marketplace" };
export const dynamic = "force-dynamic";

export default async function MarketplacePage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  const plataforma = user.is_platform_admin && !user.support;
  const rango = ROLE_RANK[activeOrg.role];
  if (!plataforma && rango < ROLE_RANK.agent) redirect("/app");

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 md:p-6">
      <header>
        <h1 className="text-xl font-semibold">Marketplace</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {traduzir("Os dados, o texto e as fotos de cada unidade, prontos para publicar no Facebook.", user.idioma)}
        </p>
      </header>
      <ColaDeMarketplace puedeEditarStock={plataforma || rango >= ROLE_RANK.manager} />
    </div>
  );
}
