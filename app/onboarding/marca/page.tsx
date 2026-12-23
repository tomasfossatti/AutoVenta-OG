import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { leerMarca } from "@/lib/autoventa/marca";
import { traduzir } from "@/lib/i18n/dicionario";
import { createClient } from "@/lib/supabase/server";

import { MarcaEnElAlta } from "./_form";

export const dynamic = "force-dynamic";

/** Fork AutoVenta: el paso donde la agencia carga su logo y salen sus colores. */
export default async function MarcaPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/login");
  const t = (texto: string) => traduzir(texto, user.idioma);
  const inicial = await leerMarca(await createClient(), activeOrg.orgId, activeOrg.name);

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-semibold tracking-tight">{t("A sua marca")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("Suba o logo e montamos o seu catálogo web com as suas cores. Você pode mudar tudo depois.")}
        </p>
      </header>
      <MarcaEnElAlta inicial={inicial} />
    </div>
  );
}
