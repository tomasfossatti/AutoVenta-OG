/**
 * FORK AUTOVENTA — PRUEBA EN PANTALLA (DoD ítem 12) de las novedades del grupo
 * del stock (etapa 4), contra `next build` + `next start` y Supabase local, en
 * una organización de QA aislada (`qa-sembrar.mts`). Sin IA: las reglas leen.
 *
 *   1. el VENDEDOR no ve la tarjeta y la API le responde 403;
 *   2. el GERENTE ve cuatro novedades, la más nueva primero, arriba del lote
 *      nuevo (Ranger); la charla no aparece y el "vendida" no se pegó al lote;
 *   3. celular (390 px): las novedades sin scroll lateral;
 *   4. "vendida" respondiendo a la foto de la Hilux propone la Hilux; aplicar
 *      la deja Vendida y el catálogo web deja de mostrarla;
 *   5. "El Gol baja a $ 9.200.000" propone el Gol por el nombre; aplicar
 *      cambia el precio en la lista de unidades;
 *   6. "Se cayó la reserva de la Cronos" la vuelve Disponible y el catálogo
 *      web la muestra;
 *   7. "Vendida la Amarok" no propone unidad, no deja aplicar; ignorar la saca;
 *   8. decidir dos veces la misma novedad da 409 y no cambia nada;
 *   9. las cuatro decisiones quedan en la auditoría, con el antes y el después.
 *
 *   PW_CHROMIUM=/opt/pw-browsers/chromium pnpm exec tsx --env-file=.env.local evidence/autoventa-novedades-de-stock/qa-recorrido.mts http://localhost:3000
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, expect, type Browser, type Page } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3000";
const PASTA = "evidence/autoventa-novedades-de-stock";
const creds = JSON.parse(readFileSync(`${PASTA}/.qa-creds.json`, "utf8")) as {
  senha: string;
  gerente: string;
  vendedor: string;
  orgId: string;
  slug: string;
  unidades: { hilux: string; gol: string; cronos: string };
  ids: { hilux: string[]; charla: string; vendida: string; gol: string; cronos: string; amarok: string; ranger: string[] };
};
const ESPERA = 30_000;
// Solo para LEER el banco y confirmar lo que la pantalla dijo.
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function captura(page: Page, nome: string) {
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

async function catalogo(page: Page) {
  await page.goto(`${BASE}/app/products`);
  await expect(page.locator('main [data-testid="carga-desde-fotos"]')).toBeVisible({ timeout: ESPERA });
  await expect(page.getByTestId("carga-desde-fotos")).toHaveCount(1, { timeout: ESPERA });
  return page.getByTestId("grupo-novedades");
}

const novedad = (page: Page, texto: string) => page.getByTestId("grupo-novedad").filter({ hasText: texto });

async function ficha(productId: string) {
  const { data } = await admin.from("catalog_vehicle_details").select("estado").eq("product_id", productId).single();
  return (data as { estado: string }).estado;
}
async function producto(productId: string) {
  const { data } = await admin.from("catalog_products").select("preco_cents, moeda").eq("id", productId).single();
  return data as { preco_cents: number; moeda: string };
}
async function decision(messageId: string) {
  const { data } = await admin.from("autoventa_novedades_de_stock").select("*").eq("message_id", messageId).maybeSingle();
  return data as Record<string, unknown> | null;
}
async function enElCatalogoWeb(page: Page): Promise<string> {
  await page.goto(`${BASE}/catalogo/${creds.slug}`);
  await expect(page.locator("body")).toBeVisible();
  return (await page.locator("main").innerText()).toLowerCase();
}

const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  console.info("1. el vendedor no ve la tarjeta y la API le responde 403");
  {
    const page = await entrar(navegador, creds.vendedor);
    await page.goto(`${BASE}/app/products`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("carga-desde-fotos")).toHaveCount(0);
    const status = await page.evaluate(
      async (id) =>
        (
          await fetch("/api/v1/autoventa/stock-por-whatsapp/novedades", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ destino: "ignorada", mensaje_id: id }),
          })
        ).status,
      creds.ids.amarok,
    );
    expect(status).toBe(403);
    expect(await decision(creds.ids.amarok)).toBeNull();
    await page.context().close();
  }

  console.info("3. celular (390 px): las novedades sin scroll lateral");
  {
    const page = await entrar(navegador, creds.gerente, 390);
    const seccion = await catalogo(page);
    await expect(seccion.getByTestId("grupo-novedad")).toHaveCount(4, { timeout: ESPERA });
    await seccion.scrollIntoViewIfNeeded();
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(desborde).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${PASTA}/02-celular-novedades.png` });
    console.info("  📸 02-celular-novedades");
    await page.context().close();
  }

  const page = await entrar(navegador, creds.gerente);
  console.info("2. el gerente ve cuatro novedades arriba del lote nuevo");
  const seccion = await catalogo(page);
  await expect(seccion).toContainText("Novedades del grupo", { timeout: ESPERA });
  const textos = await seccion.getByTestId("grupo-novedad").allInnerTexts();
  expect(textos).toHaveLength(4);
  expect(textos[0]).toContain("Vendida la Amarok");
  expect(textos[1]).toContain("Se cayó la reserva de la Cronos");
  expect(textos[2]).toContain("El Gol baja a $ 9.200.000");
  expect(textos[3]).toContain("«vendida»");
  await expect(seccion).not.toContainText("Buen día gente");
  const lotes = page.getByTestId("grupo-stock-lote");
  await expect(lotes).toHaveCount(1);
  await expect(lotes.first()).toContainText("Ranger XLT 2019");
  await expect(lotes.first()).not.toContainText("Amarok");
  // Las novedades van arriba de los lotes.
  const yNov = (await seccion.boundingBox())!.y;
  const yLote = (await lotes.first().boundingBox())!.y;
  expect(yNov).toBeLessThan(yLote);
  await seccion.scrollIntoViewIfNeeded();
  await captura(page, "01-novedades-del-grupo");

  console.info("4. 'vendida' sobre la foto de la Hilux: aplicar la deja Vendida y sale del catálogo web");
  {
    const n = novedad(page, "«vendida»");
    await expect(n).toContainText("respondiendo a la foto");
    await expect(n.getByTestId("grupo-novedad-unidad")).toHaveValue(creds.unidades.hilux);
    await expect(n.getByTestId("grupo-novedad-cambios")).toContainText("Estado: Disponible → Vendido");
    await n.getByTestId("grupo-novedad-aplicar").click();
    await expect(page.getByText("Novedad aplicada en Toyota Hilux SRV 4x4 2020.")).toBeVisible({ timeout: ESPERA });
    await expect(novedad(page, "«vendida»")).toHaveCount(0, { timeout: ESPERA });
    expect(await ficha(creds.unidades.hilux)).toBe("vendido");
    expect(await decision(creds.ids.vendida)).toMatchObject({
      destino: "aplicada",
      product_id: creds.unidades.hilux,
      estado_nuevo: "vendido",
      precio_cents: null,
    });
    await captura(page, "03-hilux-vendida");
  }

  console.info("5. 'El Gol baja a $ 9.200.000': por el nombre, aplicar cambia el precio en la lista");
  {
    const n = novedad(page, "El Gol baja a");
    await expect(n.getByTestId("grupo-novedad-unidad")).toHaveValue(creds.unidades.gol);
    await expect(n).toContainText("Propuesta por el nombre del auto en el mensaje.");
    await expect(n.getByTestId("grupo-novedad-cambios")).toContainText("9.800.000");
    await expect(n.getByTestId("grupo-novedad-cambios")).toContainText("9.200.000");
    await n.getByTestId("grupo-novedad-aplicar").click();
    await expect(page.getByText("Novedad aplicada en Volkswagen Gol Trend 2015.")).toBeVisible({ timeout: ESPERA });
    await expect(novedad(page, "El Gol baja a")).toHaveCount(0, { timeout: ESPERA });
    expect(await producto(creds.unidades.gol)).toEqual({ preco_cents: 920_000_000, moeda: "ARS" });
    // La lista de unidades de la página (del servidor) se actualizó sin recargar a mano.
    const fila = page.getByRole("listitem").filter({ hasText: "GOL-2015" });
    await expect(fila).toContainText("$ 9.200.000", { timeout: ESPERA });
    await expect(page.getByRole("listitem").filter({ hasText: "HILUX-2020" })).toContainText("Vendido");
  }

  console.info("6. 'Se cayó la reserva de la Cronos' la vuelve Disponible");
  {
    const n = novedad(page, "Se cayó la reserva");
    await expect(n.getByTestId("grupo-novedad-unidad")).toHaveValue(creds.unidades.cronos);
    await expect(n.getByTestId("grupo-novedad-cambios")).toContainText("Estado: Reservado → Disponible");
    await n.getByTestId("grupo-novedad-aplicar").click();
    await expect(novedad(page, "Se cayó la reserva")).toHaveCount(0, { timeout: ESPERA });
    expect(await ficha(creds.unidades.cronos)).toBe("disponible");
  }

  console.info("7. 'Vendida la Amarok': sin unidad no se aplica; ignorar la saca");
  {
    const n = novedad(page, "Vendida la Amarok");
    await expect(n.getByTestId("grupo-novedad-unidad")).toHaveValue("");
    await expect(n).toContainText("El mensaje no dice de qué auto habla. Elegí la unidad.");
    await expect(n.getByTestId("grupo-novedad-aplicar")).toBeDisabled();
    await n.getByTestId("grupo-novedad-ignorar").click();
    await expect(page.getByText("Novedad ignorada.")).toBeVisible({ timeout: ESPERA });
    await expect(page.getByTestId("grupo-novedades")).toHaveCount(0, { timeout: ESPERA });
    expect(await decision(creds.ids.amarok)).toMatchObject({ destino: "ignorada", product_id: null, estado_nuevo: null });
    await expect(page.getByTestId("grupo-stock-lote")).toHaveCount(1);
    await captura(page, "04-novedades-decididas");
  }

  console.info("8. decidir dos veces la misma novedad da 409 y no cambia nada");
  {
    const status = await page.evaluate(
      async (c) =>
        (
          await fetch("/api/v1/autoventa/stock-por-whatsapp/novedades", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ destino: "aplicada", mensaje_id: c.id, producto_id: c.producto, estado: "disponible", precio: null }),
          })
        ).status,
      { id: creds.ids.vendida, producto: creds.unidades.hilux },
    );
    expect(status).toBe(409);
    expect(await ficha(creds.unidades.hilux)).toBe("vendido");
  }

  console.info("4/6. el catálogo web: sin la Hilux vendida, con la Cronos de vuelta");
  {
    const web = await navegador.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, locale: "es-AR" });
    const texto = await enElCatalogoWeb(web);
    expect(texto).not.toContain("hilux");
    expect(texto).toContain("gol trend");
    expect(texto).toContain("cronos");
    await web.screenshot({ path: `${PASTA}/05-catalogo-web-despues.png`, fullPage: true });
    console.info("  📸 05-catalogo-web-despues");
    await web.close();
  }

  console.info("9. las cuatro decisiones quedan en la auditoría");
  {
    const { data, error } = await admin
      .from("api_audit_log")
      .select("action, resource_type, resource_id, metadata")
      .eq("organization_id", creds.orgId)
      .like("action", "autoventa_novedad_de_stock.%");
    if (error) throw new Error(error.message);
    const filas = (data ?? []) as { action: string; resource_type: string; resource_id: string; metadata: Record<string, unknown> }[];
    expect(filas.filter((f) => f.action === "autoventa_novedad_de_stock.aplicada")).toHaveLength(3);
    expect(filas.filter((f) => f.action === "autoventa_novedad_de_stock.ignorada")).toHaveLength(1);
    const hilux = filas.find((f) => f.resource_id === creds.unidades.hilux)!;
    expect(hilux.resource_type).toBe("catalog_products");
    expect(hilux.metadata).toMatchObject({
      message_id: creds.ids.vendida,
      antes: { estado: "disponible", precioCents: 3_000_000, moneda: "USD" },
      despues: { estado: "vendido", precioCents: 3_000_000, moneda: "USD" },
    });
  }
  console.info("✅ recorrido completo");
} finally {
  await navegador.close();
}
