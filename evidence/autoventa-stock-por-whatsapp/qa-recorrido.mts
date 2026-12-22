/**
 * FORK AUTOVENTA — PRUEBA EN PANTALLA (DoD ítem 12) del grupo de WhatsApp del
 * stock (etapa 3), contra `next build` + `next start` y Supabase local, en una
 * organización de QA aislada (`qa-sembrar.mts`). El modelo con visión es el
 * receptor falso de la etapa 2, al que apunta OPENROUTER_BASE_URL.
 *
 *   1. el VENDEDOR no ve la tarjeta y la API le responde 403;
 *   2. sin grupos ligados, la tarjeta dice dónde se ligan;
 *   3. ligados los dos grupos, el GERENTE elige el del stock y ve los lotes:
 *      Hilux (3 fotos y su texto), Gol (texto antes de las fotos) y una foto
 *      que todavía está llegando; la charla sin fotos no aparece;
 *   4. "Cargar este auto" pone las fotos y el texto del grupo en la tarjeta;
 *   5. lee, revisa, crea: la unidad queda con las 3 fotos, el lote sale de la
 *      lista y las 3 fotos quedan marcadas como cargadas con esa unidad;
 *   6. descartar el Gol lo saca de la lista sin crear nada;
 *   7. cambiar de grupo muestra solo las fotos del grupo elegido;
 *   8. el grupo desvinculado en Conexiones avisa que no entran fotos nuevas;
 *   9. celular (390 px): los lotes sin scroll lateral;
 *  10. las tres escrituras quedan en la auditoría.
 *
 *   PUERTO=8788 REGISTRO=evidence/autoventa-stock-por-whatsapp/.receptor.json pnpm exec tsx evidence/autoventa-carga-desde-fotos/receptor-falso.mts
 *   PW_CHROMIUM=/opt/pw-browsers/chromium pnpm exec tsx --env-file=.env.local evidence/autoventa-stock-por-whatsapp/qa-recorrido.mts http://localhost:3000
 */
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, expect, type Browser, type Page } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3000";
const PASTA = "evidence/autoventa-stock-por-whatsapp";
const RECEPTOR = `${PASTA}/.receptor.json`;
const creds = JSON.parse(readFileSync(`${PASTA}/.qa-creds.json`, "utf8")) as {
  senha: string;
  gerente: string;
  vendedor: string;
  orgId: string;
  grupos: { stock: string; vip: string };
  ids: { hilux: string[]; charla: string; gol: string[]; llegando: string; vip: string };
};
const ESPERA = 30_000;
// Solo para LEER el banco y confirmar lo que la pantalla dijo, y para hacer lo
// que la tela de Conexiones haría con un WhatsApp de verdad (ligar el grupo).
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

interface Pedido {
  modelo: string;
  imagenes: string[];
  texto: string[];
  herramientas: string[];
}
const pedidos = (): Pedido[] => (existsSync(RECEPTOR) ? (JSON.parse(readFileSync(RECEPTOR, "utf8")) as Pedido[]) : []);

async function captura(page: Page, nome: string) {
  // La captura de página entera pinta el menú fijo donde quedó el scroll: volver arriba antes.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: true });
  console.info("  📸", nome);
}

async function entrar(navegador: Browser, email: string, largura = 1280): Promise<Page> {
  const ctx = await navegador.newContext({
    viewport: { width: largura, height: largura < 500 ? 844 : 900 },
    deviceScaleFactor: 2,
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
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
  // Medido (sonda cada 50 ms): la pantalla del original se dibuja primero FUERA
  // del <main> unos 150 ms, convive un instante con la copia de adentro y
  // después queda solo la de adentro. Se espera la de adentro, y que sea única.
  await expect(page.locator('main [data-testid="carga-desde-fotos"]')).toBeVisible({ timeout: ESPERA });
  const t = page.getByTestId("carga-desde-fotos");
  await expect(t).toHaveCount(1, { timeout: ESPERA });
  return t;
}

async function ligar(grupo: string, enabled: boolean) {
  const { error } = await admin.from("channel_session_groups").update({ enabled } as never).eq("id", grupo);
  if (error) throw new Error(`ligar: ${error.message}`);
}

async function usadas(): Promise<{ message_id: string; destino: string; product_id: string | null }[]> {
  const { data } = await admin
    .from("autoventa_fotos_de_stock_usadas")
    .select("message_id, destino, product_id")
    .eq("organization_id", creds.orgId);
  return (data ?? []) as { message_id: string; destino: string; product_id: string | null }[];
}

async function contarUnidades(): Promise<number> {
  const { count } = await admin.from("catalog_products").select("id", { count: "exact", head: true }).eq("organization_id", creds.orgId);
  return count ?? 0;
}

const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  console.info("1. el vendedor no ve la tarjeta y la API le responde 403");
  const vendedor = await entrar(navegador, creds.vendedor);
  await vendedor.goto(`${BASE}/app/products`);
  await expect(vendedor.getByTestId("tela-produtos")).toHaveCount(1, { timeout: ESPERA });
  await expect(vendedor.getByTestId("carga-desde-fotos")).toHaveCount(0);
  expect((await vendedor.request.get(`${BASE}/api/v1/autoventa/stock-por-whatsapp`)).status()).toBe(403);
  expect((await vendedor.request.get(`${BASE}/api/v1/autoventa/stock-por-whatsapp/fotos/${creds.ids.hilux[0]}`)).status()).toBe(403);
  await vendedor.context().close();

  console.info("2. sin grupos ligados, la tarjeta dice dónde se ligan");
  const page = await entrar(navegador, creds.gerente);
  let t = await tarjeta(page);
  await expect(t.getByTestId("grupo-stock-sin-grupos")).toContainText("Conexiones (botón Grupos del número)", { timeout: ESPERA });
  await captura(page, "01-sin-grupos");

  console.info("3. ligados los grupos, el gerente elige el del stock y ve los lotes");
  await ligar(creds.grupos.stock, true);
  await ligar(creds.grupos.vip, true);
  t = await tarjeta(page);
  const select = t.getByTestId("grupo-stock-select");
  await expect(select).toBeVisible({ timeout: ESPERA });
  await expect(select.locator("option")).toHaveText(["Clientes VIP", "Stock Autos del Valle"]);
  await select.selectOption({ label: "Stock Autos del Valle" });
  await t.getByTestId("grupo-stock-guardar").click();
  const lotes = t.getByTestId("grupo-stock-lote");
  await expect(lotes).toHaveCount(3, { timeout: ESPERA });
  await expect(t.getByTestId("grupo-stock")).toContainText("Fotos del grupo «Stock Autos del Valle»");
  // El más nuevo primero: Cronos (llegando), Gol, Hilux. La charla no es lote.
  await expect(lotes.nth(0)).toContainText("Cronos 2022");
  await expect(lotes.nth(0)).toContainText("1 foto todavía está llegando del WhatsApp.");
  await expect(lotes.nth(0).getByTestId("grupo-stock-cargar")).toBeDisabled();
  // La foto que no llegó no se dibuja rota: queda el aviso en su lugar.
  await expect(lotes.nth(0).getByTestId("grupo-stock-foto-llegando")).toHaveText("Llegando…");
  await expect(lotes.nth(0).locator("img")).toHaveCount(0);
  await expect(lotes.nth(1)).toContainText("Gol Trend 2015, 110 mil km");
  await expect(lotes.nth(1)).toContainText("2 fotos");
  await expect(lotes.nth(2)).toContainText("Hilux SRV 4x4 2020");
  await expect(lotes.nth(2)).toContainText("Carlos (dueño)");
  await expect(lotes.nth(2)).toContainText("3 fotos");
  await expect(t).not.toContainText("Mañana les paso más unidades");
  // Las miniaturas cargan de verdad (bytes del Storage por la ruta propia).
  for (const img of await lotes.nth(2).locator("img").all()) {
    await expect.poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth), { timeout: ESPERA }).toBeGreaterThan(0);
  }
  const { data: eleccion } = await admin
    .from("autoventa_grupo_de_stock")
    .select("channel_session_group_id")
    .eq("organization_id", creds.orgId)
    .single();
  expect((eleccion as { channel_session_group_id: string }).channel_session_group_id).toBe(creds.grupos.stock);
  await captura(page, "02-lotes-del-grupo");

  console.info("4. 'Cargar este auto' pone las fotos y el texto del grupo en la tarjeta");
  await lotes.nth(2).getByTestId("grupo-stock-cargar").click();
  await expect(t.getByTestId("carga-fotos-elegidas").locator("img")).toHaveCount(3, { timeout: ESPERA });
  await expect(t.getByTestId("carga-fotos-texto")).toHaveValue("Hilux SRV 4x4 2020, 80 mil km, automática, diesel. U$S 30.000");
  await expect(t.getByTestId("carga-fotos-origen")).toContainText("Fotos traídas del grupo de WhatsApp");
  await expect(t.getByTestId("grupo-stock")).toHaveCount(0);
  await captura(page, "03-lote-en-la-tarjeta");

  console.info("5. lee, revisa y crea: la unidad con las 3 fotos y el lote fuera de la lista");
  const antes = await contarUnidades();
  await t.getByTestId("carga-fotos-leer").click();
  await expect(t.getByTestId("carga-fotos-borrador")).toBeVisible({ timeout: 60_000 });
  const [pedido] = pedidos();
  expect(pedido?.imagenes).toEqual(Array(3).fill("data:image/jpeg;base64,"));
  expect(pedido?.texto.join(" ")).toContain("U$S 30.000");
  await expect(t.getByTestId("carga-nombre")).toHaveValue("Toyota Hilux SRV 4x4 2020");
  await t.getByTestId("ficha-color").fill("Gris");
  await t.getByTestId("carga-crear").click();
  await expect(page.getByText("Unidad creada con sus fotos.")).toBeVisible({ timeout: 60_000 });
  await expect(lotes).toHaveCount(2, { timeout: ESPERA });
  await expect(t).not.toContainText("Hilux SRV 4x4 2020, 80 mil km");
  expect(await contarUnidades()).toBe(antes + 1);
  const { data: unidad } = await admin
    .from("catalog_products")
    .select("id, fotos, moeda, preco_cents")
    .eq("organization_id", creds.orgId)
    .eq("nome", "Toyota Hilux SRV 4x4 2020")
    .single();
  const u = unidad as { id: string; fotos: string[]; moeda: string; preco_cents: number };
  expect(u.fotos).toHaveLength(3);
  expect(u).toMatchObject({ moeda: "USD", preco_cents: 3_000_000 });
  expect((await usadas()).sort((a, b) => a.message_id.localeCompare(b.message_id))).toEqual(
    [...creds.ids.hilux].sort().map((id) => ({ message_id: id, destino: "cargada", product_id: u.id })),
  );
  await expect(page.getByTestId("tela-produtos")).toContainText("Toyota Hilux SRV 4x4 2020", { timeout: ESPERA });
  await captura(page, "04-unidad-creada-desde-el-grupo");

  console.info("6. descartar el Gol lo saca de la lista sin crear nada");
  page.once("dialog", (d) => void d.accept());
  await lotes.nth(1).getByTestId("grupo-stock-descartar").click();
  await expect(page.getByText("Fotos descartadas.")).toBeVisible({ timeout: ESPERA });
  await expect(lotes).toHaveCount(1, { timeout: ESPERA });
  expect(await contarUnidades()).toBe(antes + 1);
  const descartadas = (await usadas()).filter((x) => x.destino === "descartada").map((x) => x.message_id).sort();
  // El lote del Gol son sus dos fotos; el texto de antes no es foto y no se marca.
  expect(descartadas).toEqual(creds.ids.gol.slice(1).sort());
  await captura(page, "05-lote-descartado");

  console.info("7. cambiar de grupo muestra solo las fotos del grupo elegido");
  await t.getByTestId("grupo-stock-cambiar").click();
  await t.getByTestId("grupo-stock-select").selectOption({ label: "Clientes VIP" });
  await t.getByTestId("grupo-stock-guardar").click();
  await expect(t.getByTestId("grupo-stock")).toContainText("Fotos del grupo «Clientes VIP»", { timeout: ESPERA });
  await expect(lotes).toHaveCount(1);
  await expect(lotes.nth(0)).not.toContainText("Cronos");
  await t.getByTestId("grupo-stock-cambiar").click();
  await t.getByTestId("grupo-stock-select").selectOption({ label: "Stock Autos del Valle" });
  await t.getByTestId("grupo-stock-guardar").click();
  await expect(t.getByTestId("grupo-stock")).toContainText("Fotos del grupo «Stock Autos del Valle»", { timeout: ESPERA });
  await expect(lotes).toHaveCount(1);
  await expect(lotes.nth(0)).toContainText("Cronos 2022");

  console.info("8. el grupo desvinculado en Conexiones avisa que no entran fotos nuevas");
  await ligar(creds.grupos.stock, false);
  t = await tarjeta(page);
  await expect(t.getByTestId("grupo-stock-apagado")).toContainText("se desvinculó en Conexiones", { timeout: ESPERA });
  await captura(page, "06-grupo-desvinculado");
  await ligar(creds.grupos.stock, true);
  await page.context().close();

  console.info("9. celular: los lotes sin scroll lateral");
  const cel = await entrar(navegador, creds.gerente, 390);
  t = await tarjeta(cel);
  await expect(t.getByTestId("grupo-stock-lote")).toHaveCount(1, { timeout: ESPERA });
  const sobra = await cel.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, "scroll lateral").toBeLessThanOrEqual(0);
  await t.scrollIntoViewIfNeeded();
  await captura(cel, "07-celular-lotes");
  await cel.context().close();

  console.info("10. las tres escrituras quedan en la auditoría");
  await expect
    .poll(async () => {
      const { data } = await admin.from("api_audit_log").select("action").eq("organization_id", creds.orgId).like("action", "autoventa_%");
      return [...new Set(((data ?? []) as { action: string }[]).map((r) => r.action))].sort();
    }, { timeout: ESPERA })
    .toEqual(["autoventa_grupo_de_stock.updated", "autoventa_lote_de_stock.cargado", "autoventa_lote_de_stock.descartado"]);

  console.info("✅ recorrido completo");
} finally {
  await navegador.close();
}
