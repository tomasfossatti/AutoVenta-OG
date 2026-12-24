/**
 * A MOEDA DA ORGANIZAÇÃO — PROVA PELA TELA (DoD item 12).
 *
 * Os testes unitários provam que `formatCents` deriva o locale certo e que a
 * rota ignora a moeda do corpo. Isto prova o que um dono de loja no México faz
 * de verdade: abre Configurações, escolhe Peso mexicano, cadastra uma unidade,
 * e lê o preço na tela — não um mock de `Intl`, o `next start` real contra o
 * Postgres real.
 *
 * Dois atos, e o segundo é o que fecha o círculo:
 *   1. Configurações › Organização: mudar para MXN, salvar, RECARREGAR a
 *      página e confirmar que persistiu — não só que o formulário aceitou.
 *   2. Catálogo: cadastrar uma unidade e ler `$ 249,90` na lista. Em AutoVenta a
 *      moeda é da unidade (peso argentino ou dólar), e a da organização não muda isso.
 *
 * Devolve a organização para BRL no final: outros specs que compartilham este
 * banco local presumem `'BRL'`.
 *
 * Pré-requisito: `.e2e-creds.json` (gerado por scripts/seed-e2e-credentials.ts).
 */
import { mkdirSync } from "node:fs";
import * as path from "node:path";

import { createClient } from "@supabase/supabase-js";

import { credenciaisSupabaseDeTeste } from "../../scripts/lib/env-de-teste";
import { esperarCacheCurtoVencer } from "./helpers/cache-curto";
import { definirIdioma } from "./helpers/idioma";
import { test, expect, type Page } from "./helpers/test";

import { lerCreds, loginComoAdmin } from "./helpers/login-admin";

let creds = lerCreds();
// ⚠️ `evidence/`, não `.superpowers/evidence/` — a segunda é gitignored de
// propósito. Escrever nela fazia o journey map citar caminho que `git
// ls-files` não conhece (reprova em `tests/unit/evidencia-citada.test.ts`) e,
// mais grave: um rerun deste spec não atualizava a evidência que o mapa cita,
// porque as duas pastas divergem. Mesmo padrão de `agente-novo-e-uso.spec.ts`,
// `followup-linguagem.spec.ts` e outros ~15 specs.
const EVIDENCE = path.join(process.cwd(), "evidence", "moeda-da-organizacao");
mkdirSync(EVIDENCE, { recursive: true });

async function loginAdmin(page: Page): Promise<void> {
  creds = await loginComoAdmin(page, creds);
}

/** Código único por execução — reruns num banco compartilhado ficam verdes. */
const SUFIXO = Date.now().toString(36);

// Dois casos, cada um com `loginComoAdmin`. O helper espera a janela TOTP
// virar quando o código da suíte já foi usado — e essa espera sozinha come os
// 30 s do teto global. Medido no CI: o primeiro caso passou em 7,9 s; o segundo
// estourou 30 s esperando a linha do produto, enquanto o `afterEach` já tinha
// navegado de volta para Configurações. Mesmo padrão de `navegacao.spec.ts` e
// `prova-painel-provedores.spec.ts`.
test.describe.configure({ timeout: 90_000 });

test.describe("moeda da organização", () => {
  // AutoVenta: guardar la organización la deja en español (`8e905bb3d`). La
  // administradora queda con preferencia propia en portugués para que la pantalla
  // no cambie de idioma en medio de la prueba, y al final se devuelve la
  // organización como nació: es de toda la suite, y en español las pruebas que
  // vienen después (webhooks, actualización del sistema) buscarían textos que ya
  // no están.
  test.beforeAll(async () => {
    await definirIdioma(creds.users.admin!.id, "pt-BR");
  });
  test.afterAll(async () => {
    // A espera do cache curto (31 s) não cabe nos 30 s de um hook.
    test.setTimeout(90_000);
    const c = credenciaisSupabaseDeTeste();
    const db = createClient(c.url, c.serviceRole, { auth: { persistSession: false } });
    const { error } = await db.from("organizations").update({ locale: "pt-BR" }).eq("id", creds.org_id!);
    if (error) throw new Error(`devolver o idioma da organização: ${error.message}`);
    await definirIdioma(creds.users.admin!.id, null);
    await esperarCacheCurtoVencer();
  });

  test.afterEach(async ({ page }) => {
    // Devolve o padrão para não vazar estado a outros specs do mesmo banco.
    await page.goto("/app/settings/tenant");
    const moeda = page.locator("#currency");
    if (await moeda.isVisible().catch(() => false)) {
      await moeda.click();
      await page.getByRole("option", { name: /^BRL/ }).click();
      // Esta tela passou a ter DOIS botões "Salvar": o deste formulário e o das
    // permissões de texto retido, que vive noutro cartão. O clique aponta para o
    // formulário DONO do seletor de moeda — aperto de escopo, não afrouxamento:
    // antes casava qualquer "salvar" da página inteira.
    await page
      .locator("form")
      .filter({ has: page.locator("#currency") })
      .getByRole("button", { name: /salvar/i })
      .click();
      await expect(page.getByText(/organização atualizada/i)).toBeVisible({ timeout: 10_000 });
    }
  });

  test("mudar para peso mexicano persiste depois de recarregar", async ({ page }) => {
    await loginAdmin(page);
    await page.goto("/app/settings/tenant");

    const moeda = page.locator("#currency");
    await expect(moeda).toBeVisible();
    // Estado inicial: a única organização deste banco local nasce em BRL.
    await expect(moeda).toContainText("BRL");

    await page.screenshot({ path: path.join(EVIDENCE, "moeda-01-antes.png") });

    await moeda.click();
    await page.getByRole("option", { name: /^MXN/ }).click();
    // Esta tela passou a ter DOIS botões "Salvar": o deste formulário e o das
    // permissões de texto retido, que vive noutro cartão. O clique aponta para o
    // formulário DONO do seletor de moeda — aperto de escopo, não afrouxamento:
    // antes casava qualquer "salvar" da página inteira.
    await page
      .locator("form")
      .filter({ has: page.locator("#currency") })
      .getByRole("button", { name: /salvar/i })
      .click();
    await expect(page.getByText(/organização atualizada/i)).toBeVisible({ timeout: 10_000 });

    await page.screenshot({ path: path.join(EVIDENCE, "moeda-02-mxn-salvo.png") });

    // ⚠️ O TESTE É O RELOAD, não o toast. Um formulário que só atualiza o
    // estado local em memória mostraria "salvo" e a tela recarregada voltaria
    // a BRL — foi exatamente o defeito que o seletor de idioma do perfil teve
    // meses antes desta feature.
    await page.reload();
    await expect(page.locator("#currency")).toContainText("MXN");

    await page.screenshot({ path: path.join(EVIDENCE, "moeda-03-mxn-apos-reload.png") });
  });

  test("a unidade nova fica em peso argentino, sem herdar a moeda da organização", async ({ page }) => {
    await loginAdmin(page);

    // Precondição: a organização em MXN. Em AutoVenta cada unidade tem a própria
    // moeda (ARS ou USD, `app/app/products/_client.tsx`) e a da organização não entra.
    await page.goto("/app/settings/tenant");
    await page.locator("#currency").click();
    await page.getByRole("option", { name: /^MXN/ }).click();
    // Esta tela passou a ter DOIS botões "Salvar": o deste formulário e o das
    // permissões de texto retido, que vive noutro cartão. O clique aponta para o
    // formulário DONO do seletor de moeda — aperto de escopo, não afrouxamento:
    // antes casava qualquer "salvar" da página inteira.
    await page
      .locator("form")
      .filter({ has: page.locator("#currency") })
      .getByRole("button", { name: /salvar/i })
      .click();
    await expect(page.getByText(/organização atualizada/i)).toBeVisible({ timeout: 10_000 });

    await page.goto("/app/products");
    await expect(page.getByTestId("tela-produtos")).toBeVisible();
    await page.getByTestId("novo-produto").click();
    await expect(page.getByTestId("form-produto")).toBeVisible();

    const codigo = `E2E-MXN-${SUFIXO}`;
    await page.getByTestId("produto-codigo").fill(codigo);
    await page.getByLabel(/^Nome$/).fill("Producto de prueba MXN");
    await page.getByTestId("produto-preco").fill("249,90");
    await page.getByTestId("salvar-produto").click();
    await expect(page.getByText(/produto cadastrado/i)).toBeVisible({ timeout: 15_000 });

    const linha = page.getByTestId(`produto-${codigo}`);
    await expect(linha).toBeVisible({ timeout: 15_000 });

    // ⚠️ A ASSERÇÃO É O NÚMERO, não a presença da linha: `$249.90` seria a
    // convenção do México, ou seja, a moeda da organização vazando para a unidade.
    // (Quem cobre a escrita de cada moeda é `lib/money.test.ts`.)
    await expect(linha).toContainText(/\$\s249,90/);
    await expect(linha).not.toContainText("$249.90");
    await expect(linha).not.toContainText("MXN 249,90");

    await page.screenshot({ path: path.join(EVIDENCE, "moeda-04-unidade-em-ars.png") });
  });
});
