import { describe, expect, it } from "vitest";

import { destinosDaInterface } from "@/lib/navigation/interface";
import { NAV_DESTINATIONS } from "@/lib/navigation/registry";

import { DESTINOS_DEL_CELULAR, destinosDelCelular } from "./navegacion-celular";

describe("navegación del celular (AutoVenta)", () => {
  it("cada destino existe en el catálogo de navegación", () => {
    const hrefs = new Set(NAV_DESTINATIONS.map((d) => d.href));
    for (const href of DESTINOS_DEL_CELULAR) expect(hrefs.has(href)).toBe(true);
  });

  it("un vendedor ve Inbox, Notificaciones y App en el celular, en ese orden", () => {
    const visibles = destinosDaInterface(undefined, false, "agent");
    expect(destinosDelCelular(visibles)).toEqual([
      "/app/inbox",
      "/app/settings/notifications",
      "/app/settings/aplicativo",
    ]);
  });

  it("no agrega una pantalla que el rol no puede ver", () => {
    expect(destinosDelCelular([{ href: "/app/settings/notifications" }])).toEqual([
      "/app/settings/notifications",
    ]);
  });

  it("un administrador suma Contenido, y nada más", () => {
    const visibles = destinosDaInterface(undefined, false, "admin");
    const enCelular = destinosDelCelular(visibles);
    expect(enCelular).not.toContain("/app/kanban");
    expect(enCelular).not.toContain("/app/agenda");
    expect(enCelular).not.toContain("/app/metrics");
    expect(enCelular).toEqual([
      "/app/inbox",
      "/app/contenido",
      "/app/settings/notifications",
      "/app/settings/aplicativo",
    ]);
  });
});
