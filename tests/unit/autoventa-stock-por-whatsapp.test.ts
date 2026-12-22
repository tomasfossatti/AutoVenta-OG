import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { AUDIT_ACTIONS } from "@/lib/audit/actions";
import { isPublicPath } from "@/lib/auth/public-paths";
import { DICIONARIO, traduzir } from "@/lib/i18n/dicionario";
import { TEXTOS_AUTOVENTA_STOCK_POR_WHATSAPP } from "@/lib/i18n/autoventa-stock-por-whatsapp";

/**
 * FORK AUTOVENTA — o grupo de WhatsApp do estoque (etapa 3 do stock por fotos):
 * o que o gerente lê sai em espanhol, as rotas seguem atrás da sessão e do
 * papel de gerente, toda escrita passa pela trava de suporte e é auditada, e a
 * migration chega a quem instala (apêndice no baseline).
 *
 * Etapa 4 (migration 9912): as novidades do grupo ("vendida", "baixa para U$S
 * 28.000") seguem a mesma régua, com a rota `novedades` e a seção da tarjeta.
 */
const ROTAS = [
  "app/api/v1/autoventa/stock-por-whatsapp/route.ts",
  "app/api/v1/autoventa/stock-por-whatsapp/lotes/route.ts",
  "app/api/v1/autoventa/stock-por-whatsapp/fotos/[id]/route.ts",
  "app/api/v1/autoventa/stock-por-whatsapp/novedades/route.ts",
];
const ARQUIVOS = [
  "app/app/products/_fotos-del-grupo.tsx",
  "app/app/products/_carga-desde-fotos.tsx",
  "app/app/products/_novedades-del-grupo.tsx",
  ...ROTAS,
];

function fonte(arquivo: string): string {
  return readFileSync(path.join(process.cwd(), arquivo), "utf8");
}

function chavesUsadas(): string[] {
  const chaves = new Set<string>();
  for (const arquivo of ARQUIVOS) {
    const texto = fonte(arquivo);
    for (const m of texto.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)+)"/g)) chaves.add(m[1]!);
    for (const m of texto.matchAll(/\bt\([^()"]*\?\s*"([^"]+)"\s*:\s*"([^"]+)"\s*\)/g)) {
      chaves.add(m[1]!);
      chaves.add(m[2]!);
    }
    // Só valor que é frase ou rótulo (maiúscula ou espaço): `destino: "cargada"`
    // e `action: "x.y"` são vocabulário, não texto de tela.
    for (const m of texto.matchAll(/^\s+[a-z_]+:\s*\n?\s*"((?:[^"\\]|\\.)+)",$/gm)) {
      if (/^[A-ZÀ-Ú]|\s/.test(m[1]!)) chaves.add(m[1]!.replace(/\\"/g, '"'));
    }
  }
  return [...chaves];
}

describe("grupo do estoque: textos em espanhol", () => {
  it("o levantamento acha os textos (o teste não passa vazio)", () => {
    const chaves = chavesUsadas();
    expect(chaves.length).toBeGreaterThan(40);
    expect(chaves).toContain("Carregar este veículo");
    expect(chaves).toContain("Alguma dessas fotos não é do grupo do estoque.");
    expect(chaves).toContain("Novidades do grupo");
    expect(chaves).toContain("Essa unidade não tem ficha de veículo. Abra a unidade e preencha a ficha antes de mudar o estado.");
  });

  it.each(chavesUsadas())("%s tem tradução para es", (chave) => {
    const temEntrada = DICIONARIO[chave]?.es !== undefined || traduzir(chave, "es") !== chave;
    expect(temEntrada).toBe(true);
  });

  it("toda entrada do módulo tem o espanhol escrito", () => {
    for (const [chave, valor] of Object.entries(TEXTOS_AUTOVENTA_STOCK_POR_WHATSAPP)) {
      expect(valor.es, chave).toBeTruthy();
    }
  });
});

describe("grupo do estoque: as rotas", () => {
  it.each([
    "/api/v1/autoventa/stock-por-whatsapp",
    "/api/v1/autoventa/stock-por-whatsapp/lotes",
    "/api/v1/autoventa/stock-por-whatsapp/fotos/x",
    "/api/v1/autoventa/stock-por-whatsapp/novedades",
  ])(
    "%s não é pública: sem sessão, o proxy recusa antes do handler",
    (caminho) => {
      expect(isPublicPath(caminho)).toBe(false);
    },
  );

  it.each(ROTAS)("%s é de gerente", (rota) => {
    expect(fonte(rota)).toMatch(/requireRole\("manager"/);
  });

  it("toda escrita passa pela trava de suporte antes do efeito e é auditada", () => {
    const grupo = fonte(ROTAS[0]!);
    const lotes = fonte(ROTAS[1]!);
    const novedades = fonte(ROTAS[3]!);
    const put = grupo.slice(grupo.indexOf("export async function PUT"));
    for (const corpo of [
      put,
      lotes.slice(lotes.indexOf("export async function POST")),
      novedades.slice(novedades.indexOf("export async function POST")),
    ]) {
      expect(corpo.indexOf("requireSupportWrite()")).toBeGreaterThan(-1);
      expect(corpo.indexOf("requireSupportWrite()")).toBeLessThan(corpo.indexOf("createClient()"));
      expect(corpo).toMatch(/await audit\(/);
    }
    // A foto só lê.
    expect(fonte(ROTAS[2]!)).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });

  it("as ações auditadas estão no vocabulário", () => {
    for (const acao of [
      "autoventa_grupo_de_stock.updated",
      "autoventa_lote_de_stock.cargado",
      "autoventa_lote_de_stock.descartado",
      "autoventa_novedad_de_stock.aplicada",
      "autoventa_novedad_de_stock.ignorada",
    ]) {
      expect(AUDIT_ACTIONS).toContain(acao);
    }
  });

  it("a escrita usa o cliente da sessão (a RLS da 9911 cobra), e o service role só baixa a foto", () => {
    const leitura = fonte("lib/autoventa/stock-por-whatsapp-leitura.ts");
    expect(leitura.match(/createAdminClient\(\)/g)).toHaveLength(1);
    expect(leitura).toMatch(/createAdminClient\(\)\.storage\.from\("whatsapp-media"\)\.download/);
    for (const rota of ROTAS.filter((r) => !r.includes("novedades"))) expect(fonte(rota)).not.toMatch(/createAdminClient/);
    // A rota das novidades só lê a bandeira do módulo de serviços (é da instalação), como o PATCH de produto.
    const novedades = fonte(ROTAS[3]!);
    expect(novedades.match(/createAdminClient\(\)/g)).toHaveLength(1);
    expect(novedades).toMatch(/moduloLigado\(createAdminClient\(\), MODULO_SERVICOS\)/);
    expect(fonte("lib/autoventa/novedades-de-stock-leitura.ts")).not.toMatch(/createAdminClient/);
  });

  it("a novidade aplicada audita o antes e o depois, com a unidade como recurso", () => {
    const corpo = fonte(ROTAS[3]!);
    expect(corpo).toMatch(/resourceType: "catalog_products",\s*resourceId: productoId/);
    expect(corpo).toMatch(/metadata: \{ message_id: d\.mensaje_id, antes: r\.antes, despues: r\.despues \}/);
  });
});

describe("novidades do grupo: a migration 9912", () => {
  const migrations = readdirSync(path.join(process.cwd(), "supabase/migrations"));
  const arquivo = migrations.find((m) => /_9912_autoventa_novedades_de_stock\.sql$/.test(m));

  it("existe, com manifest e reversão, e o baseline a traz", () => {
    expect(arquivo).toBeDefined();
    expect(fonte(`supabase/migrations/${arquivo}`)).toMatch(/^-- manifest: /);
    expect(fonte("supabase/fork/revertir/9912_autoventa_novedades_de_stock.sql")).toMatch(
      /drop table if exists public\.autoventa_novedades_de_stock/,
    );
    expect(fonte("supabase/baseline.sql")).toContain("create table if not exists public.autoventa_novedades_de_stock");
  });
});

describe("grupo do estoque: a migration", () => {
  const migrations = readdirSync(path.join(process.cwd(), "supabase/migrations"));
  const arquivo = migrations.find((m) => /_9911_autoventa_stock_por_whatsapp\.sql$/.test(m));

  it("existe, com manifest e reversão", () => {
    expect(arquivo).toBeDefined();
    expect(fonte(`supabase/migrations/${arquivo}`)).toMatch(/^-- manifest: /);
    expect(fonte("supabase/fork/revertir/9911_autoventa_stock_por_whatsapp.sql")).toMatch(/drop table if exists public\.autoventa_grupo_de_stock/);
  });

  it("o baseline traz as duas tabelas (é o que o self-host aplica)", () => {
    const baseline = fonte("supabase/baseline.sql");
    expect(baseline).toContain("create table if not exists public.autoventa_grupo_de_stock");
    expect(baseline).toContain("create table if not exists public.autoventa_fotos_de_stock_usadas");
  });
});
