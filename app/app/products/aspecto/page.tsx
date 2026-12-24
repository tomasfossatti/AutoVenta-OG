import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { leerMarca } from "@/lib/autoventa/marca";
import { traduzir } from "@/lib/i18n/dicionario";
import { createClient } from "@/lib/supabase/server";

import { AspectoDelCatalogo } from "./_form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Logo, cores e dados" };

/**
 * Fork AutoVenta: el mismo editor del paso "Tu marca" del alta, para la agencia que
 * ya está operando. Solo administrador, como la marca del sistema que también cambia.
 */
export default async function AspectoPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg || ROLE_RANK[activeOrg.role] < ROLE_RANK.admin) redirect("/app/products");
  const t = (texto: string) => traduzir(texto, user.idioma);
  const inicial = await leerMarca(await createClient(), activeOrg.orgId, activeOrg.name);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-6">
      <header className="space-y-1">
        <Link href="/app/products" className="text-sm underline underline-offset-2">
          ← {t("Voltar aos produtos")}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{t("Logo, cores e dados")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("É o que aparece no seu catálogo web. A cor principal também pinta o seu sistema.")}
        </p>
      </header>
      <AspectoDelCatalogo inicial={inicial} />
    </div>
  );
}
