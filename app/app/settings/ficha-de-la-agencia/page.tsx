/**
 * Ficha da agência (fork AutoVenta, F1). Todo membro lê; gerente para cima
 * edita. Os dados vêm de `leerFicha` (`lib/autoventa/ficha.ts`), a porta única.
 */
import { redirect } from "next/navigation";

import { CabecalhoDaSubTela } from "@/components/settings/CabecalhoDaSubTela";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { leerFicha } from "@/lib/autoventa/ficha";
import { traduzir } from "@/lib/i18n/dicionario";
import { createClient } from "@/lib/supabase/server";

import { FormularioDeLaFicha, type NumeroDeWhatsapp } from "./_form";

export const metadata = { title: "Ficha de la agencia" };
export const dynamic = "force-dynamic";

export default async function FichaDeLaAgenciaPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  const idioma = user.idioma;
  const puedeEditar =
    (user.is_platform_admin && !user.support) || ROLE_RANK[activeOrg.role] >= ROLE_RANK.manager;

  const supabase = await createClient();
  const [leida, sesiones] = await Promise.all([
    leerFicha(supabase, activeOrg.orgId),
    supabase
      .from("channel_sessions")
      .select("id, display_name, phone_number")
      .eq("organization_id", activeOrg.orgId)
      .is("archived_at", null)
      .not("phone_number", "is", null)
      .order("created_at", { ascending: true }),
  ]);

  const numeros: NumeroDeWhatsapp[] = (sesiones.data ?? []).map((s) => ({
    id: s.id as string,
    etiqueta: [s.display_name, s.phone_number].filter(Boolean).join(" · "),
  }));

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto p-6">
      <CabecalhoDaSubTela titulo={traduzir("Ficha da agência", idioma)} idioma={idioma}>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {traduzir(
            "Tudo o que define a sua agência em um só lugar: o conteúdo, o catálogo, o atendente de IA e a pauta usam estes dados.",
            idioma,
          )}
        </p>
      </CabecalhoDaSubTela>

      {leida.ok ? (
        <FormularioDeLaFicha
          ficha={leida.ficha}
          marcaDelSistema={leida.marcaDelSistema}
          faltantes={leida.faltantes}
          numeros={numeros}
          puedeEditar={puedeEditar}
        />
      ) : (
        <p className="max-w-2xl rounded-md border border-destructive/40 p-4 text-sm text-destructive">
          {leida.error.campo
            ? `${traduzir("Um dado salvo na ficha não é válido", idioma)} (${leida.error.campo}): ${leida.error.mensaje}`
            : traduzir("Não foi possível carregar a ficha da agência.", idioma)}
        </p>
      )}
    </div>
  );
}
