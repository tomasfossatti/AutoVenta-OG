/**
 * La conexión con la financiera (fork AutoVenta, migration 9917). Solo
 * administrador: cada agencia carga su propio usuario.
 */
import { redirect } from "next/navigation";

import { CabecalhoDaSubTela } from "@/components/settings/CabecalhoDaSubTela";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { estadoDeFinanciera } from "@/lib/autoventa/financiera";
import { traduzir } from "@/lib/i18n/dicionario";
import { createAdminClient } from "@/lib/supabase/admin";

import { FormularioDeFinanciera } from "./_form";

export const metadata = { title: "Financiera" };
export const dynamic = "force-dynamic";

export default async function FinancieraPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  const esAdmin = (user.is_platform_admin && !user.support) || ROLE_RANK[activeOrg.role] >= ROLE_RANK.admin;
  if (!esAdmin) redirect("/app/settings");

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto p-6">
      <CabecalhoDaSubTela titulo={traduzir("Financeira", user.idioma)} idioma={user.idioma}>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {traduzir("O usuário da sua agência na Decreditos, para o assistente cotar as parcelas dos carros do estoque.", user.idioma)}
        </p>
      </CabecalhoDaSubTela>
      <FormularioDeFinanciera inicial={await estadoDeFinanciera(createAdminClient(), activeOrg.orgId)} />
    </div>
  );
}
