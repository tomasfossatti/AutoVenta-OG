/**
 * FORK AUTOVENTA — PROVA PELA TELA (DoD item 12) do catálogo web (migration
 * 9910), contra `next build` + `next start` e Supabase local, numa organização
 * de QA isolada (`qa-sembrar.mts`). Sem chaves de IA nem WhatsApp.
 *
 *   1. antes de publicar, o visitante recebe 404 no endereço da agência;
 *   2. o GERENTE abre Catálogo, vê a tarjeta apagada, publica com o número
 *      escrito como o dono escreve ("+54 9 351 555-1234") e salva;
 *   3. o VISITANTE (sem sessão) vê as três unidades disponíveis e não vê a
 *      Cronos señada; a sem preço diz "Consultar precio"; a 0 km tem selo;
 *   4. busca e filtros: "toyota", 0 km, ordem por menor preço;
 *   5. a ficha da Hilux: três fotos com setas, dados, e o botão de WhatsApp
 *      com o número normalizado e o auto nomeado na mensagem;
 *   6. o gerente esconde os preços e a página passa a "Consultar precio";
 *   7. o VENDEDOR vê o estado e o link, mas não muda nada; a rota recusa (403);
 *   8. a Hilux é señada e some da lista, e a ficha dela responde 404;
 *   9. celular (390 px), lista e ficha sem rolagem lateral;
 *  10. o gerente despublica e o endereço volta a 404.
 *
 *   PW_CHROMIUM=/opt/pw-browsers/chromium pnpm exec tsx --env-file=.env.local evidence/autoventa-catalogo-web/qa-recorrido.mts http://localhost:3000
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, expect, type Browser, type Page } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3000";
const PASTA = "evidence/autoventa-catalogo-web";
const creds = JSON.parse(readFileSync(`${PASTA}/.qa-creds.json`, "utf8")) as {
  senha: string; gerente: string; vendedor: string; orgId: string; slug: string; produtos: Record<string, string>;
};
const ESPERA = 30_000;
const PAGINA = `${BASE}/catalogo/${creds.slug}`;
// Só para o passo 8, que simula o efeito da seña (o fluxo da seña tem prova
// própria em evidence/autoventa-etapa-3-sena). Toda ação do recorrido é pela tela.
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function captura(page: Page, nome: string) {
  await page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: true });
  console.info("  📸", nome);
}

async function entrar(navegador: Browser, email: string): Promise<Page> {
  const page = await (await navegador.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, locale: "es-AR" })).newPage();
  await page.goto(`${BASE}/login`);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(creds.senha);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/app(\/|$)/, { timeout: ESPERA });
  return page;
}

async function visitante(navegador: Browser, largura = 1280): Promise<Page> {
  const ctx = await navegador.newContext({
    viewport: { width: largura, height: largura < 500 ? 844 : 900 },
    deviceScaleFactor: 2,
    locale: "es-AR",
  });
  return ctx.newPage();
}

async function semRolagemLateral(page: Page) {
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, "rolagem lateral").toBeLessThanOrEqual(0);
}

async function tarjeta(page: Page) {
  await page.goto(`${BASE}/app/products`);
  const t = page.getByTestId("catalogo-web");
  await expect(t).toBeVisible({ timeout: ESPERA });
  return t;
}

async function salvar(page: Page) {
  await page.getByTestId("catalogo-web-salvar").click();
  await expect(page.getByText("Listo, el catálogo web quedó guardado.")).toBeVisible({ timeout: ESPERA });
}

const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  console.info("1. antes de publicar: 404");
  const anonimo = await visitante(navegador);
  const r404 = await anonimo.goto(PAGINA);
  expect(r404?.status()).toBe(404);
  await expect(anonimo.getByText("Este catálogo no está disponible.")).toBeVisible();
  await expect(anonimo.getByText("Inbox")).toHaveCount(0);
  await captura(anonimo, "01-antes-de-publicar-404");

  console.info("2. el gerente publica");
  const gerente = await entrar(navegador, creds.gerente);
  const card = await tarjeta(gerente);
  await expect(card.getByText("Catálogo web", { exact: true })).toBeVisible();
  await expect(card.getByText("La página está apagada.", { exact: false })).toBeVisible();
  await expect(card.getByTestId("catalogo-web-link")).toHaveText(`http://localhost:3000/catalogo/${creds.slug}`);
  await captura(gerente, "02-tarjeta-apagada");
  await gerente.getByTestId("catalogo-web-publicar").click();
  await gerente.getByTestId("catalogo-web-whatsapp").fill("+54 9 351 555-1234");
  await salvar(gerente);
  await expect(gerente.getByTestId("catalogo-web-whatsapp")).toHaveValue("5493515551234");
  await expect(card.getByRole("link", { name: "Abrir la página" })).toBeVisible();
  await captura(gerente, "03-tarjeta-publicada");

  console.info("3. el visitante ve el stock disponible");
  const r200 = await anonimo.goto(PAGINA);
  expect(r200?.status()).toBe(200);
  await expect(anonimo.getByRole("heading", { name: "Autos del Valle" })).toBeVisible();
  const tarjetas = anonimo.locator("main ul > li");
  await expect(tarjetas).toHaveCount(3);
  await expect(anonimo.getByText("Fiat Cronos")).toHaveCount(0);
  // Mais recentes primeiro: a última semeada é a Hilux.
  await expect(tarjetas.nth(0)).toContainText("Toyota Hilux SRV 2.8");
  await expect(tarjetas.nth(0)).toContainText("2021 · 62.000 km · Diésel · Automática");
  await expect(tarjetas.nth(0)).toContainText("$ 45.000.000");
  await expect(tarjetas.filter({ hasText: "Etios" })).toContainText("Consultar precio");
  await expect(tarjetas.filter({ hasText: "Etios" })).toContainText("Sin foto");
  await expect(tarjetas.filter({ hasText: "Amarok" })).toContainText("0 km");
  await expect(tarjetas.filter({ hasText: "Amarok" })).toContainText("US$ 52.000");
  await expect(anonimo.getByText(",00")).toHaveCount(0);
  await expect(anonimo.getByText("3 unidades disponibles").first()).toBeVisible();
  expect(await anonimo.title()).toBe("Autos del Valle · Catálogo de autos");
  await captura(anonimo, "04-catalogo-publico");

  console.info("4. búsqueda y filtros");
  await anonimo.getByRole("searchbox").fill("toyota");
  await expect(tarjetas).toHaveCount(2);
  await anonimo.getByRole("searchbox").fill("");
  await anonimo.getByLabel("Todas las condiciones").selectOption("0km");
  await expect(tarjetas).toHaveCount(1);
  await expect(tarjetas.first()).toContainText("Amarok");
  await captura(anonimo, "05-filtro-0km");
  await anonimo.getByLabel("Todas las condiciones").selectOption("todas");
  await anonimo.getByLabel("Ordenar por").selectOption("precio_asc");
  // Pesos antes que dólares, y "Consultar precio" al final.
  await expect(tarjetas.nth(0)).toContainText("Hilux");
  await expect(tarjetas.nth(1)).toContainText("Amarok");
  await expect(tarjetas.nth(2)).toContainText("Etios");
  await anonimo.getByLabel("Ordenar por").selectOption("recientes");

  console.info("5. la ficha de la Hilux");
  await tarjetas.filter({ hasText: "Hilux" }).getByRole("link").click();
  await anonimo.waitForURL(new RegExp(`/catalogo/${creds.slug}/${creds.produtos["HLX-21"]}$`));
  await expect(anonimo.getByRole("heading", { name: "Toyota Hilux SRV 2.8" })).toBeVisible();
  await expect(anonimo.getByRole("button", { name: /^Ver foto/ })).toHaveCount(3);
  await anonimo.getByRole("button", { name: "Foto siguiente" }).click();
  await expect(anonimo.getByRole("button", { name: "Ver foto 2" })).toHaveAttribute("aria-current", "true");
  for (const [rotulo, valor] of [["Condición", "Usado"], ["Kilometraje", "62.000 km"], ["Transmisión", "Automática"], ["Versión", "SRV 2.8 4x4"], ["Color", "Plata"]]) {
    await expect(anonimo.locator("dl > div").filter({ hasText: rotulo })).toContainText(valor);
  }
  await expect(anonimo.getByText("Único dueño, service oficial al día.")).toBeVisible();
  const wa = await anonimo.getByRole("link", { name: "Consultar por WhatsApp" }).getAttribute("href");
  const url = new URL(wa!);
  expect(url.origin + url.pathname).toBe("https://wa.me/5493515551234");
  expect(url.searchParams.get("text")).toBe(
    `¡Hola! Me interesa esta unidad que vi en el catálogo: Toyota Hilux SRV 2.8. http://localhost:3000/catalogo/${creds.slug}/${creds.produtos["HLX-21"]}`,
  );
  await captura(anonimo, "06-ficha-con-whatsapp");

  console.info("6. el gerente esconde los precios");
  await tarjeta(gerente);
  await gerente.getByTestId("catalogo-web-precio").click();
  await salvar(gerente);
  await anonimo.goto(PAGINA);
  await expect(tarjetas.filter({ hasText: "Consultar precio" })).toHaveCount(3);
  await expect(anonimo.getByText("$ 45.000.000")).toHaveCount(0);
  await captura(anonimo, "07-sin-precios");
  await tarjeta(gerente);
  await gerente.getByTestId("catalogo-web-precio").click();
  await salvar(gerente);

  console.info("7. el vendedor no cambia nada");
  const vendedor = await entrar(navegador, creds.vendedor);
  const cardV = await tarjeta(vendedor);
  await expect(cardV.getByTestId("catalogo-web-publicar")).toBeDisabled();
  await expect(vendedor.getByTestId("catalogo-web-salvar")).toHaveCount(0);
  await expect(vendedor.getByTestId("catalogo-web-whatsapp")).toHaveCount(0);
  const status = await vendedor.evaluate(async () => {
    const r = await fetch("/api/v1/autoventa/catalogo-web", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ habilitado: false, mostrar_precio: true, whatsapp: null }),
    });
    return r.status;
  });
  expect(status).toBe(403);
  await captura(vendedor, "08-vendedor-solo-lee");

  console.info("8. la Hilux se seña y sale de la página");
  const { error } = await admin
    .from("catalog_vehicle_details")
    .update({ estado: "senado" } as never)
    .eq("product_id", creds.produtos["HLX-21"]);
  if (error) throw new Error(error.message);
  await anonimo.goto(PAGINA);
  await expect(tarjetas).toHaveCount(2);
  await expect(anonimo.getByText("Hilux")).toHaveCount(0);
  const fichaSenada = await anonimo.goto(`${PAGINA}/${creds.produtos["HLX-21"]}`);
  expect(fichaSenada?.status()).toBe(404);
  await admin.from("catalog_vehicle_details").update({ estado: "disponible" } as never).eq("product_id", creds.produtos["HLX-21"]);

  console.info("9. celular");
  const celular = await visitante(navegador, 390);
  await celular.goto(PAGINA);
  await expect(celular.locator("main ul > li")).toHaveCount(3);
  await semRolagemLateral(celular);
  await captura(celular, "09-celular-catalogo");
  await celular.goto(`${PAGINA}/${creds.produtos["HLX-21"]}`);
  await expect(celular.getByRole("link", { name: "Consultar por WhatsApp" })).toBeVisible();
  await semRolagemLateral(celular);
  await captura(celular, "10-celular-ficha");

  console.info("10. el gerente despublica");
  await tarjeta(gerente);
  await gerente.getByTestId("catalogo-web-publicar").click();
  await salvar(gerente);
  const volta = await anonimo.goto(PAGINA);
  expect(volta?.status()).toBe(404);
  console.info("✅ recorrido completo");
} finally {
  await navegador.close();
}
