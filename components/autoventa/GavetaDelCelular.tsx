"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { ContadorDaFila } from "@/components/shell/ContadorDaFila";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/auth/AuthProvider";
import { useT } from "@/hooks/i18n/useT";
import { usePrefetchPorIntencao } from "@/hooks/navigation/prefetchPorIntencao";
import { destinosDelCelular } from "@/lib/autoventa/navegacion-celular";
import { destinosDaInterface } from "@/lib/navigation/interface";
import { NAV_DESTINATIONS } from "@/lib/navigation/registry";
import { List } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

/**
 * El menú ☰ del celular en AutoVenta: Inbox y las dos pantallas de cuenta que
 * hacen falta para los avisos. La regla y el porqué están en
 * `lib/autoventa/navegacion-celular.ts`.
 *
 * Reemplaza a la gaveta del original (`GavetaDeNavegacao`), que abría el menú
 * lateral completo. En la computadora no cambia nada: este botón lleva
 * `md:hidden`, igual que el hamburguesa original, y arriba de `md` manda la
 * barra lateral.
 *
 * El botón va literal dentro del `SheetTrigger asChild` para que el gate
 * `tests/unit/controle-decorativo.test.ts` lo reconozca (ver `MobileSidebar.tsx`).
 */
export function GavetaDelCelular() {
  const t = useT();
  const pathname = usePathname();
  const intencao = usePrefetchPorIntencao();
  const { user, activeOrg } = useAuth();
  const [open, setOpen] = useState(false);

  const visibles = destinosDaInterface(
    activeOrg?.interface_settings,
    user.is_platform_admin && !user.support,
    activeOrg?.role ?? null,
    activeOrg?.modulos_ligados ?? [],
    activeOrg?.capacidades_ligadas ?? [],
  );
  const destinos = destinosDelCelular(visibles)
    .map((href) => NAV_DESTINATIONS.find((d) => d.href === href))
    .filter((d) => d !== undefined);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11 md:hidden"
          aria-label={t("Abrir navegação")}
          // Ancla de los e2e, que no dependen del idioma de la interfaz.
          data-menu-celular
        >
          <List size={22} aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        data-casca="menu"
        data-casca-movel=""
        className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-0 p-0 pt-12 sm:max-w-xs"
      >
        <SheetTitle className="sr-only">{t("Navegação principal")}</SheetTitle>
        <nav aria-label={t("Navegação principal")} className="px-2 py-1">
          <ul className="space-y-1">
            {destinos.map((destino) => {
              const Icone = destino.icon;
              const aqui = pathname === destino.href || pathname.startsWith(`${destino.href}/`);
              return (
                <li key={destino.href}>
                  <Link
                    href={destino.href}
                    {...intencao(destino.href)}
                    aria-current={aqui ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "relative flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors",
                      aqui
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                    )}
                  >
                    <Icone size={20} weight={aqui ? "fill" : "regular"} aria-hidden />
                    <span className="truncate">{t(destino.label)}</span>
                    {destino.contador === "fila" && <ContadorDaFila compacto={false} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
