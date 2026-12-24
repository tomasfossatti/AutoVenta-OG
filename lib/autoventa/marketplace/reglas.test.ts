import { describe, expect, it } from "vitest";

import { esquemaDeCambio, grupoDe, linkDeFacebook, sePuedeRegistrar } from "./reglas";

describe("en qué lista cae cada unidad", () => {
  it.each([
    [null, true, "publicar"],
    ["pendiente", true, "publicar"],
    ["rechazada", true, "publicar"],
    ["en_revision", true, "publicadas"],
    ["publicada", true, "publicadas"],
    ["publicada", false, "baja"],
    ["en_revision", false, "baja"],
    ["pendiente", false, null],
    ["rechazada", false, null],
    [null, false, null],
  ] as const)("%s con disponible=%s va en %s", (estado, disponible, grupo) => {
    expect(grupoDe(estado, disponible)).toBe(grupo);
  });
});

describe("registrar", () => {
  const lista = { disponible: true, faltanObligatorios: false };
  it("la primera vez pide la unidad disponible y completa", () => {
    expect(sePuedeRegistrar(null, lista)).toBe(true);
    expect(sePuedeRegistrar("rechazada", lista)).toBe(true);
    expect(sePuedeRegistrar("pendiente", { ...lista, faltanObligatorios: true })).toBe(false);
    expect(sePuedeRegistrar(null, { ...lista, disponible: false })).toBe(false);
  });
  it("lo que ya está en Facebook se actualiza aunque se haya vendido", () => {
    expect(sePuedeRegistrar("en_revision", { disponible: false, faltanObligatorios: true })).toBe(true);
  });
  it("una baja no se reabre: la unidad empieza un registro nuevo", () => {
    expect(sePuedeRegistrar("dada_de_baja", lista)).toBe(false);
  });

  const registro = { accion: "registrar", updated_at: null, estado: "publicada", perfil: "Vendedor Uno" };
  it("exige el perfil y acepta el link vacío", () => {
    expect(esquemaDeCambio.safeParse({ ...registro, perfil: "  " }).success).toBe(false);
    expect(esquemaDeCambio.parse({ ...registro, link: " ", motivo: "" })).toMatchObject({ link: null, motivo: null });
  });
  it("no deja registrar una baja ni un estado inventado por esta vía", () => {
    expect(esquemaDeCambio.safeParse({ ...registro, estado: "dada_de_baja" }).success).toBe(false);
    expect(esquemaDeCambio.safeParse({ ...registro, organization_id: "otra" }).success).toBe(false);
  });
});

describe("el link", () => {
  it("acepta los de Facebook, con cualquier subdominio", () => {
    expect(linkDeFacebook(" https://www.facebook.com/marketplace/item/1/ ")).toBe("https://www.facebook.com/marketplace/item/1/");
    expect(linkDeFacebook("https://facebook.com/x")).toBe("https://facebook.com/x");
  });
  it.each([
    "http://www.facebook.com/x",
    "https://facebook.com.sitio.test/x",
    "https://otrofacebook.com/x",
    "https://facebook.com@sitio.test/x",
    "https://usuario:clave@facebook.com/x",
    "javascript:alert(1)",
    "facebook.com/x",
  ])("rechaza %s", (l) => expect(linkDeFacebook(l)).toBeNull());
});
