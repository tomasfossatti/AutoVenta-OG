import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { PONTO_FICHA_DESDE_FOTOS } from "@/lib/autoventa/carga-desde-fotos";
import { PONTOS_DE_IA } from "@/lib/ai/pontos/registro";
import { isPublicPath } from "@/lib/auth/public-paths";
import { DICIONARIO, traduzir } from "@/lib/i18n/dicionario";
import { TEXTOS_AUTOVENTA_CARGA_DESDE_FOTOS } from "@/lib/i18n/autoventa-carga-desde-fotos";

/**
 * FORK AUTOVENTA — carga de unidade pelas fotos (etapa 2 do stock por fotos):
 * o que o gerente lê sai em espanhol, o ponto de IA exige modelo que veja
 * imagem e chame ferramenta, e a rota segue atrás da sessão.
 */
const ARQUIVOS = ["app/app/products/_carga-desde-fotos.tsx", "app/api/v1/autoventa/carga-desde-fotos/route.ts"];

function fonte(arquivo: string): string {
  return readFileSync(path.join(process.cwd(), arquivo), "utf8");
}

function chavesUsadas(): string[] {
  const chaves = new Set<string>();
  for (const arquivo of ARQUIVOS) {
    const texto = fonte(arquivo);
    // t("…"), os dois lados de t(cond ? "…" : "…") e os mapas de rótulo e de
    // motivo, que passam por t() depois.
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

describe("carga pelas fotos: textos em espanhol", () => {
  it("o levantamento acha os textos (o teste não passa vazio)", () => {
    const chaves = chavesUsadas();
    expect(chaves.length).toBeGreaterThan(30);
    // As três famílias que o levantamento precisa alcançar.
    expect(chaves).toContain("Lendo as fotos…");
    expect(chaves).toContain("Quilometragem");
    expect(chaves.some((c) => c.startsWith("O modelo de IA configurado não lê fotos"))).toBe(true);
  });

  it.each(chavesUsadas())("%s tem tradução para es", (chave) => {
    const temEntrada = DICIONARIO[chave]?.es !== undefined || traduzir(chave, "es") !== chave;
    expect(temEntrada).toBe(true);
  });

  it("toda entrada do módulo tem o espanhol escrito", () => {
    for (const [chave, valor] of Object.entries(TEXTOS_AUTOVENTA_CARGA_DESDE_FOTOS)) {
      expect(valor.es, chave).toBeTruthy();
    }
  });
});

describe("carga pelas fotos: o ponto de IA", () => {
  const ponto = PONTOS_DE_IA.find((p) => p.id === PONTO_FICHA_DESDE_FOTOS);

  it("está no registro, exige imagem e ferramenta, e aponta o emissor certo", () => {
    expect(ponto).toBeDefined();
    expect(ponto?.exige).toEqual({ imagem: true, tools: true });
    expect(ponto?.emissor).toBe("lib/autoventa/carga-desde-fotos-leitura.ts");
    // Sem `fixo`: a agência escolhe o modelo no painel (o barato do stack não vê fotos).
    expect(ponto?.fixo).toBeUndefined();
  });

  it("o emissor passa o id do ponto, literal, ao runModelCall", () => {
    expect(fonte("lib/autoventa/carga-desde-fotos-leitura.ts")).toContain(`purpose: "${PONTO_FICHA_DESDE_FOTOS}"`);
  });

  it("os textos do ponto têm espanhol (IA › Provedores e Execuções)", () => {
    for (const texto of [ponto!.rotulo, ponto!.oQueFaz, ponto!.sintomaDeFalha]) {
      expect(traduzir(texto, "es"), texto).not.toBe(texto);
    }
  });
});

describe("carga pelas fotos: a rota", () => {
  it("não é pública: sem sessão, o proxy recusa antes do handler", () => {
    expect(isPublicPath("/api/v1/autoventa/carga-desde-fotos")).toBe(false);
  });

  it("é de gerente, passa pela trava de suporte e tem teto de leituras", () => {
    const rota = fonte("app/api/v1/autoventa/carga-desde-fotos/route.ts");
    expect(rota).toMatch(/requireSupportWrite\(\)/);
    expect(rota).toMatch(/requireRole\("manager"/);
    expect(rota).toMatch(/checkRateLimit\(/);
    // Não cria nada: quem cria é a pantalla, pelas rotas do catálogo.
    expect(rota).not.toMatch(/\.insert\(|\.upsert\(|\.update\(/);
  });
});
