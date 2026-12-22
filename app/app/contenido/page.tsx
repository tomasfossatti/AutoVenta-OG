/**
 * Contenido: el calendario semanal de publicaciones (fork AutoVenta, F3).
 * Todo miembro lo ve; gerente para arriba edita y administrador aprueba. La
 * ruta y la base lo vuelven a exigir.
 */
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";

import { CalendarioDeContenido } from "./_components/CalendarioDeContenido";

export const metadata: Metadata = { title: "Contenido" };
export const dynamic = "force-dynamic";

export default async function ContenidoPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  const plataforma = user.is_platform_admin && !user.support;
  const rango = ROLE_RANK[activeOrg.role];

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 md:p-6">
      <header>
        <h1 className="text-xl font-semibold">{traduzir("Conteúdo", user.idioma)}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {traduzir("As publicações da semana, prontas para revisar, gravar e aprovar.", user.idioma)}
        </p>
      </header>
      <CalendarioDeContenido
        puedeEditar={plataforma || rango >= ROLE_RANK.manager}
        puedeAprobar={plataforma || rango >= ROLE_RANK.admin}
      />
    </div>
  );
}
