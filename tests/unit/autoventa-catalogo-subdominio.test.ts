import { readFileSync } from "node:fs";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * FORK AUTOVENTA — o catálogo no subdomínio da agência: a rota que autoriza o
 * certificado, o desvio do proxy e o bloco do Caddy que depende dos dois.
 */
const catalogoPublicoDoSlug = vi.hoisted(() => vi.fn());
vi.mock("@/lib/autoventa/catalogo-web-leitura", () => ({ catalogoPublicoDoSlug }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { GET } from "@/app/api/v1/autoventa/catalogo-web/dominio/route";
import { env } from "@/lib/env";
import { proxy } from "@/proxy";

const ROTA = "/api/v1/autoventa/catalogo-web/dominio";
const perguntar = async (dominio: string) =>
  (await GET(new NextRequest(`http://app:3000${ROTA}?domain=${dominio}`))).status;
const pedir = (host: string, caminho: string) =>
  proxy(new NextRequest(`http://${host}${caminho}`, { headers: { host } }));

beforeEach(() => {
  vi.spyOn(env, "AUTOVENTA_CATALOGO_DOMINIO", "get").mockReturnValue("autoventacrm.com");
  vi.spyOn(env, "NEXT_PUBLIC_APP_URL", "get").mockReturnValue("https://autoventacrm.com");
  catalogoPublicoDoSlug.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe("a rota que o Caddy consulta antes de emitir o certificado", () => {
  it("aprova só a agência que publicou", async () => {
    catalogoPublicoDoSlug.mockImplementation(async (_: unknown, slug: string) => (slug === "abba" ? { slug } : null));
    expect(await perguntar("abba.autoventacrm.com")).toBe(200);
    expect(await perguntar("apagada.autoventacrm.com")).toBe(404);
  });

  it("recusa outro domínio sem ir ao banco", async () => {
    expect(await perguntar("abba.evil.com")).toBe(404);
    expect(await perguntar("www.autoventacrm.com")).toBe(404);
    expect(await perguntar("")).toBe(404);
    expect(catalogoPublicoDoSlug).not.toHaveBeenCalled();
  });

  it("falha do banco não aprova", async () => {
    catalogoPublicoDoSlug.mockRejectedValue(new Error("fora do ar"));
    expect(await perguntar("abba.autoventacrm.com")).toBe(503);
  });
});

describe("o proxy no host da agência", () => {
  it("serve o catálogo na raiz", async () => {
    const r = await pedir("abba.autoventacrm.com", "/");
    expect(new URL(r.headers.get("x-middleware-rewrite")!).pathname).toBe("/catalogo/abba");
  });

  it.each(["/login", "/app/inbox", "/api/v1/health"])("%s não chega ao app", async (caminho) => {
    const r = await pedir("abba.autoventacrm.com", caminho);
    expect(new URL(r.headers.get("x-middleware-rewrite")!).pathname).toBe("/catalogo/abba/nao-encontrado");
  });

  it("o domínio do app segue igual", async () => {
    const r = await pedir("autoventacrm.com", "/login");
    expect(r.headers.get("x-middleware-rewrite")).toBeNull();
  });
});

describe.each(["Caddyfile", "Caddyfile.single-server"])("%s", (arquivo) => {
  const texto = readFileSync(path.join(process.cwd(), arquivo), "utf8");

  it("só emite certificado sob demanda com a aprovação da rota", () => {
    expect(texto).toContain(`ask http://app:3000${ROTA}`);
  });

  it("o bloco dos subdomínios também recusa o webhook global do WAHA", () => {
    const bloco = texto.slice(texto.indexOf("\nhttps:// {"), texto.indexOf("\nimport "));
    expect(bloco).toContain("on_demand");
    expect(bloco).toContain("respond @waha_global 403");
  });
});
