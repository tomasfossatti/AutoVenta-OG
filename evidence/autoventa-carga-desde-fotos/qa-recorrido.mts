/**
 * FORK AUTOVENTA — PRUEBA EN PANTALLA (DoD ítem 12) de la carga de unidad desde
 * fotos, contra `next build` + `next start` y Supabase local, en una
 * organización de QA aislada (`qa-sembrar.mts`). El modelo con visión es el
 * receptor falso (`receptor-falso.mts`), al que apunta OPENROUTER_BASE_URL.
 *
 *   1. el VENDEDOR no ve la tarjeta (crear unidades es de gerente);
 *   2. el GERENTE elige tres fotos y escribe el texto que vino con ellas;
 *   3. con el modelo barato (DeepSeek, sin visión) la pantalla dice qué hacer
 *      y NINGUNA foto sale de la instalación;
 *   4. el DUEÑO (admin, el único que elige modelos) entra a IA › Proveedores y
 *      elige para "Leer las fotos de un auto" un modelo con visión;
 *   5. vuelve a leer: las tres fotos viajan como imagen con el texto, y la
 *      pantalla muestra el borrador, lo que falta y la moneda en dólares;
 *   6. completa el color, crea la unidad y la unidad queda en el catálogo con
 *      sus tres fotos en orden, la ficha y el precio en USD;
 *   7. la llamada queda en Ejecuciones con el punto propio;
 *   8. descartar un borrador no crea nada;
 *   9. celular (390 px): el borrador sin scroll lateral.
 *
 *   PW_CHROMIUM=/opt/pw-browsers/chromium pnpm exec tsx --env-file=.env.local evidence/autoventa-carga-desde-fotos/qa-recorrido.mts http://localhost:3000
 */
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, expect, type Browser, type Page } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3000";
const PASTA = "evidence/autoventa-carga-desde-fotos";
const RECEPTOR = `${PASTA}/.receptor.json`;
const creds = JSON.parse(readFileSync(`${PASTA}/.qa-creds.json`, "utf8")) as {
  senha: string; gerente: string; vendedor: string; dueno: string; orgId: string; slug: string; fotos: string[];
};
const ESPERA = 30_000;
const PONTO = "autoventa_ficha_desde_fotos";
const TEXTO = "Hilux SRV 4x4 2020, 80 mil km, automática, diesel. U$S 30.000";
// Solo para LEER el banco y confirmar lo que la pantalla dijo. Toda acción es por la pantalla.
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

interface Pedido {
  modelo: string; autorizacion_presente: boolean; imagenes: string[]; texto: string[]; herramientas: string[]; ya_respondio: boolean;
}
const pedidos = (): Pedido[] => (existsSync(RECEPTOR) ? (JSON.parse(readFileSync(RECEPTOR, "utf8")) as Pedido[]) : []);

async function captura(page: Page, nome: string) {
  await page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: true });
  console.info("  📸", nome);
}

async function entrar(navegador: Browser, email: string, largura = 1280): Promise<Page> {
  const ctx = await navegador.newContext({
    viewport: { width: largura, height: largura < 500 ? 844 : 900 },
    deviceScaleFactor: 2,
    locale: "es-AR",
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(creds.senha);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/app(\/|$)/, { timeout: ESPERA });
  return page;
}

async function tarjeta(page: Page) {
  await page.goto(`${BASE}/app/products`);
  // Justo después de navegar, la pantalla del original queda duplicada unos
  // 150 ms (medido: dos `tela-produtos` y después una). Se espera a que quede una.
  await expect(page.getByTestId("tela-produtos")).toHaveCount(1, { timeout: ESPERA });
  const t = page.getByTestId("carga-desde-fotos");
  await expect(t).toBeVisible({ timeout: ESPERA });
  return t;
}

async function contarUnidades(): Promise<number> {
  const { count } = await admin.from("catalog_products").select("id", { count: "exact", head: true }).eq("organization_id", creds.orgId);
  return count ?? 0;
}

const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  console.info("1. el vendedor no ve la tarjeta");
  const vendedor = await entrar(navegador, creds.vendedor);
  await vendedor.goto(`${BASE}/app/products`);
  await expect(vendedor.getByTestId("tela-produtos")).toBeVisible({ timeout: ESPERA });
  await expect(vendedor.getByTestId("carga-desde-fotos")).toHaveCount(0);
  await vendedor.context().close();

  console.info("2. el gerente elige las fotos y el texto");
  const page = await entrar(navegador, creds.gerente);
  let t = await tarjeta(page);
  await expect(t).toContainText("Cargar un auto desde fotos");
  await captura(page, "01-tarjeta");
  await t.getByTestId("carga-fotos-entrada").setInputFiles(creds.fotos);
  await expect(t.getByTestId("carga-fotos-elegidas").locator("img")).toHaveCount(3);
  await t.getByTestId("carga-fotos-texto").fill(TEXTO);
  await captura(page, "02-fotos-elegidas");

  console.info("3. con DeepSeek (sin visión) avisa qué hacer y no manda nada");
  await t.getByTestId("carga-fotos-leer").click();
  const aviso = t.getByTestId("carga-fotos-aviso");
  await expect(aviso).toContainText("no lee fotos", { timeout: ESPERA });
  await expect(aviso).toContainText("Quien administra la cuenta");
  await expect(aviso).toContainText("Leer las fotos de un auto");
  expect(pedidos(), "ninguna foto salió").toHaveLength(0);
  await captura(page, "03-modelo-sin-vision");

  console.info("4. el dueño elige en IA › Proveedores un modelo con visión para el punto");
  const dueno = await entrar(navegador, creds.dueno);
  await dueno.goto(`${BASE}/app/ai/providers`);
  await expect(dueno.getByTestId("painel-de-provedores")).toBeVisible({ timeout: ESPERA });
  await dueno.getByTestId("avancado-perceber").click();
  const cartao = dueno.getByTestId(`ponto-${PONTO}`);
  await expect(cartao).toContainText("Leer las fotos de un auto");
  await cartao.getByTestId(`provider-${PONTO}`).click();
  await dueno.getByRole("option", { name: /OpenRouter/i }).click();
  const modelo = cartao.getByTestId(`modelo-${PONTO}`);
  if ((await modelo.evaluate((e) => e.tagName)) === "INPUT") {
    await modelo.fill("google/gemini-2.5-flash");
  } else {
    await modelo.click();
    await dueno.getByRole("option", { name: /gemini-2\.5-flash/i }).first().click();
  }
  await cartao.getByTestId(`salvar-${PONTO}`).click();
  await expect
    .poll(async () => {
      const { data } = await admin.from("ai_purpose_bindings").select("provider, model_id").eq("organization_id", creds.orgId).eq("purpose", PONTO).maybeSingle();
      return data ? `${(data as { provider: string }).provider}/${(data as { model_id: string }).model_id}` : null;
    }, { timeout: ESPERA })
    .toBe("openrouter/google/gemini-2.5-flash");
  await cartao.scrollIntoViewIfNeeded();
  await captura(dueno, "04-proveedor-del-punto");
  await dueno.context().close();

  console.info("5. lee de nuevo: fotos como imagen, borrador en pantalla");
  t = await tarjeta(page);
  await t.getByTestId("carga-fotos-entrada").setInputFiles(creds.fotos);
  await t.getByTestId("carga-fotos-texto").fill(TEXTO);
  await t.getByTestId("carga-fotos-leer").click();
  const borrador = t.getByTestId("carga-fotos-borrador");
  await expect(borrador).toBeVisible({ timeout: 60_000 });
  const [pedido] = pedidos();
  expect(pedido?.modelo).toBe("google/gemini-2.5-flash");
  expect(pedido?.imagenes).toEqual(Array(3).fill("data:image/jpeg;base64,"));
  expect(pedido?.texto.join(" ")).toContain(TEXTO);
  expect(pedido?.herramientas).toEqual(["proponer_unidad"]);
  expect(pedido?.autorizacion_presente).toBe(true);
  await expect(t.getByTestId("carga-nombre")).toHaveValue("Toyota Hilux SRV 4x4 2020");
  await expect(t.getByTestId("carga-marca")).toHaveValue("Toyota");
  await expect(t.getByTestId("carga-precio")).toHaveValue("30.000");
  await expect(t.getByTestId("ficha-moneda")).toHaveValue("USD");
  await expect(t.getByTestId("ficha-anio")).toHaveValue("2020");
  await expect(t.getByTestId("ficha-km")).toHaveValue("80000");
  await expect(t.getByTestId("ficha-combustible")).toHaveValue("diesel");
  await expect(t.getByTestId("ficha-transmision")).toHaveValue("automatica");
  await expect(t.getByTestId("carga-fotos-faltantes")).toContainText("Color");
  await captura(page, "05-borrador");

  console.info("6. completa el color y crea la unidad con sus fotos");
  const antes = await contarUnidades();
  await t.getByTestId("ficha-color").fill("Gris");
  await t.getByTestId("carga-crear").click();
  await expect(page.getByText("Unidad creada con sus fotos.")).toBeVisible({ timeout: 60_000 });
  await expect(t.getByTestId("carga-fotos-borrador")).toHaveCount(0);
  await expect(page.getByTestId("tela-produtos")).toContainText("Toyota Hilux SRV 4x4 2020", { timeout: ESPERA });
  expect(await contarUnidades()).toBe(antes + 1);
  const { data: unidad } = await admin
    .from("catalog_products")
    .select("id, nome, marca, preco_cents, moeda, fotos, descricao, ativo")
    .eq("organization_id", creds.orgId)
    .eq("nome", "Toyota Hilux SRV 4x4 2020")
    .single();
  const u = unidad as { id: string; marca: string; preco_cents: number; moeda: string; fotos: string[]; descricao: string; ativo: boolean };
  expect(u).toMatchObject({ marca: "Toyota", preco_cents: 3_000_000, moeda: "USD", ativo: true });
  expect(u.fotos).toHaveLength(3);
  expect(u.descricao).toBe("Cuero, service oficial al día.");
  const { data: ficha } = await admin.from("catalog_vehicle_details").select("*").eq("product_id", u.id).single();
  expect(ficha).toMatchObject({
    condicion: "usado", modelo: "Hilux", version: "SRV 4x4", anio: 2020, kilometros: 80000,
    combustible: "diesel", transmision: "automatica", color: "Gris", estado: "disponible",
  });
  await captura(page, "06-unidad-creada");

  console.info("7. la llamada queda en Ejecuciones con el punto propio");
  const { data: llamadas } = await admin.from("llm_calls").select("purpose, provider, model").eq("organization_id", creds.orgId);
  expect(llamadas).toEqual([{ purpose: PONTO, provider: "openrouter", model: "google/gemini-2.5-flash" }]);

  console.info("8. descartar un borrador no crea nada");
  const antesDeDescartar = await contarUnidades();
  t = await tarjeta(page);
  await t.getByTestId("carga-fotos-entrada").setInputFiles(creds.fotos.slice(0, 1));
  await t.getByTestId("carga-fotos-leer").click();
  await expect(t.getByTestId("carga-fotos-borrador")).toBeVisible({ timeout: 60_000 });
  await t.getByTestId("carga-descartar").click();
  await expect(t.getByTestId("carga-fotos-borrador")).toHaveCount(0);
  await expect(t.getByTestId("carga-fotos-elegidas")).toHaveCount(0);
  expect(await contarUnidades()).toBe(antesDeDescartar);
  await page.context().close();

  console.info("9. celular: el borrador sin scroll lateral");
  const cel = await entrar(navegador, creds.gerente, 390);
  t = await tarjeta(cel);
  await t.getByTestId("carga-fotos-entrada").setInputFiles(creds.fotos);
  await t.getByTestId("carga-fotos-leer").click();
  await expect(t.getByTestId("carga-fotos-borrador")).toBeVisible({ timeout: 60_000 });
  const sobra = await cel.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, "scroll lateral").toBeLessThanOrEqual(0);
  await t.scrollIntoViewIfNeeded();
  await captura(cel, "07-celular-borrador");
  await cel.context().close();

  console.info("✅ recorrido completo");
} finally {
  await navegador.close();
}
