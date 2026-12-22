import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { argumentosDaDescricao } from "@/lib/autoventa/catalogo-web";
import { isPublicPath } from "@/lib/auth/public-paths";
import { DICIONARIO, traduzir } from "@/lib/i18n/dicionario";
import { TEXTOS_AUTOVENTA_CATALOGO_WEB } from "@/lib/i18n/autoventa-catalogo-web";

/**
 * FORK AUTOVENTA — o catálogo web (migration 9910): o que o visitante e o
 * gerente leem sai em espanhol, e o proxy só abre os dois caminhos da página.
 */
const ARQUIVOS = [
  "app/catalogo/[slug]/page.tsx",
  "app/catalogo/[slug]/[id]/page.tsx",
  "app/catalogo/[slug]/_formato.ts",
  "app/catalogo/[slug]/_muitas-visitas.tsx",
  "app/catalogo/[slug]/_piezas.tsx",
  "app/onboarding/marca/page.tsx",
  "app/onboarding/marca/_form.tsx",
  "app/app/products/aspecto/page.tsx",
  "app/app/products/aspecto/_form.tsx",
  "app/api/v1/autoventa/marca/route.ts",
  "components/autoventa/EditorDeMarca.tsx",
  "app/catalogo/[slug]/not-found.tsx",
  "app/app/products/_catalogo-web.tsx",
  "app/api/v1/autoventa/catalogo-web/route.ts",
];

/** Textos que chegam ao `t` por uma constante, fora do alcance da busca por `t("…")`. */
const POR_CONSTANTE = [
  ...["Único dueño", "service oficial", "service al día", "listo para transferir", "4x4", "techo solar",
    "tapizado de cuero", "cámara trasera", "cubiertas nuevas", "7 asientos"].flatMap((d) => argumentosDaDescricao(d)),
  "Fundo", "Principal", "Detalhes", "Atrás do logo", "Capa e faixas", "Etiquetas e linhas",
  "Financiamos", "Recebemos usados", "Damos garantia por escrito", "Sua marca", "O preço é",
  "Preço total", "Entrega, com saldo a financiar",
];

function chavesUsadas(): string[] {
  const chaves = new Set<string>(POR_CONSTANTE);
  for (const arquivo of ARQUIVOS) {
    const fonte = readFileSync(path.join(process.cwd(), arquivo), "utf8");
    for (const m of fonte.matchAll(/\bt\(\s*"([^"]+)"/g)) chaves.add(m[1]!);
  }
  return [...chaves];
}

describe("catálogo web: textos em espanhol", () => {
  it("o levantamento acha os textos das telas (o teste não passa vazio)", () => {
    expect(chavesUsadas().length).toBeGreaterThan(30);
  });

  it.each(chavesUsadas())("%s tem tradução para es", (chave) => {
    // "Catálogo web", "0 km" e afins se escrevem igual nas duas línguas: a
    // prova é a entrada existir, não o texto mudar.
    const temEntrada = DICIONARIO[chave]?.es !== undefined || traduzir(chave, "es") !== chave;
    expect(temEntrada).toBe(true);
  });

  it("toda entrada do módulo tem o espanhol escrito", () => {
    for (const [chave, valor] of Object.entries(TEXTOS_AUTOVENTA_CATALOGO_WEB)) {
      expect(valor.es, chave).toBeTruthy();
    }
  });
});

describe("catálogo web: o que o proxy deixa passar sem sessão", () => {
  const uuid = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";
  it.each([`/catalogo/abba-group-cars`, `/catalogo/abba-group-cars/${uuid}`, `/catalogo/a1`])("%s é público", (p) => {
    expect(isPublicPath(p)).toBe(true);
  });
  it.each([
    "/catalogo",
    "/catalogo/",
    "/catalogo/Abba",
    "/catalogo/abba/editar",
    `/catalogo/abba/${uuid}/editar`,
    "/catalogo/-abba",
    "/api/v1/autoventa/catalogo-web/outra",
  ])("%s não é público", (p) => {
    expect(isPublicPath(p)).toBe(false);
  });

  // A API passa pelo proxy sem cookie por ser porta de token: quem decide é a
  // rota, que autentica sessão ou `dsk_…` nos dois métodos. Se um método perder
  // o `resolveAuthDual`, ele fica aberto, e é isso que este caso vigia.
  it("a API é porta de token e a rota autentica GET e PUT", () => {
    expect(isPublicPath("/api/v1/autoventa/catalogo-web")).toBe(true);
    const rota = readFileSync(
      path.join(process.cwd(), "app/api/v1/autoventa/catalogo-web/route.ts"),
      "utf8",
    );
    const metodos = [...rota.matchAll(/export async function (GET|PUT|POST|PATCH|DELETE)\b/g)];
    expect(metodos.map((m) => m[1]).sort()).toEqual(["GET", "PUT"]);
    expect(rota.match(/await resolveAuthDual\(/g)).toHaveLength(2);
  });
});
