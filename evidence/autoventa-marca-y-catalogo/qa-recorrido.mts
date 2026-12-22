/**
 * FORK AUTOVENTA — PRUEBA EN PANTALLA de la marca de la agencia y del catálogo web
 * rediseñado, contra `next build` + `next start` y Supabase local, con una agencia
 * inventada y sin claves de IA ni WhatsApp.
 *
 *   A. alta: el nombre, el paso "Tu marca", el logo da los colores, se corrige uno,
 *      se vuelve a los del logo, se cargan los datos y se guarda;
 *   B. catálogo del sistema: un auto pasa a "entrega" y se publica la página;
 *   C. visitante: colores de la agencia aplicados, orden, etiquetas, entrega, filtros,
 *      ficha con fotos deslizables, parecidos y auto vendido;
 *   D. sin desborde lateral en 320, 390, 768 y 1280 px, ni errores de consola;
 *   E. la agencia ya operando edita todo desde Catálogo, y el vendedor no puede.
 *
 *   bash evidence/autoventa-marca-y-catalogo/correr.sh
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { chromium, expect, type Browser, type Page } from "@playwright/test";

const BASE = process.env.NEXT_PUBLIC_APP_URL!;
const CARPETA = "evidence/autoventa-marca-y-catalogo";
const ESPERA = 20_000;
const leer = () =>
  JSON.parse(readFileSync(join(tmpdir(), "qa-autoventa-marca.json"), "utf8")) as {
    senha: string; dueno: string; vendedor: string; orgId: string; slug: string; productos: Record<string, string>;
  };
let creds = leer();
const PAGINA = `${BASE}/catalogo/${creds.slug}`;
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const errores: string[] = [];

const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
async function abrir(ancho: number, b: Browser = navegador): Promise<Page> {
  const contexto = await b.newContext({
    viewport: { width: ancho, height: ancho < 500 ? 844 : 900 }, deviceScaleFactor: 2, locale: "es-AR",
    hasTouch: ancho < 500, isMobile: ancho < 500,
  });
  const p = await contexto.newPage();
  p.on("console", (m) => m.type() === "error" && errores.push(`${p.url()} · ${m.text()}`));
  p.on("pageerror", (e) => errores.push(`${p.url()} · ${e.message}`));
  return p;
}
async function entrar(email: string, ancho = 1280): Promise<Page> {
  const p = await abrir(ancho);
  await p.goto(`${BASE}/login`);
  await p.locator("#email").fill(email);
  await p.locator("#password").fill(creds.senha);
  await p.locator('button[type="submit"]').click();
  await p.waitForURL(/\/(app|onboarding)(\/|$)/, { timeout: ESPERA });
  return p;
}
const captura = async (p: Page, nombre: string, fullPage = true) => {
  await p.screenshot({ path: `${CARPETA}/${nombre}.jpg`, type: "jpeg", quality: 72, fullPage });
  console.info("  captura", nombre);
};
const fondoDe = (p: Page, selector: string) => p.locator(selector).first().evaluate((e) => getComputedStyle(e).backgroundColor);
const sinDesborde = async (p: Page, donde: string) => {
  const sobra = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, `desborde lateral en ${donde}`).toBeLessThanOrEqual(0);
};
/** El logo inventado: letras blancas y un trazo naranja sobre azul. */
async function logoDePrueba(fondo: string, letras: string, trazo: string): Promise<Buffer> {
  const p = await navegador.newPage({ viewport: { width: 700, height: 300 } });
  await p.setContent(`<div id="l" style="width:560px;height:200px;background:${fondo};color:${letras};font:900 62px sans-serif;display:grid;place-content:center;text-align:center;line-height:1">
    AUTOS<br>DEL VALLE<i style="display:block;height:16px;margin-top:14px;background:${trazo}"></i></div>`);
  const png = await p.locator("#l").screenshot({ type: "png" });
  await p.close();
  return png;
}

try {
  console.info("A. el alta pide la marca");
  const dueno = await entrar(creds.dueno);
  await dueno.waitForURL(/\/onboarding\/welcome/, { timeout: ESPERA });
  await dueno.locator("#display_name").fill("Autos del Valle");
  await dueno.locator('input[name="o_que_faz"]').first().check();
  await dueno.locator('input[type="checkbox"]').check();
  await dueno.getByRole("button", { name: "Continuar" }).click();
  await dueno.waitForURL(/\/onboarding\/marca/, { timeout: ESPERA });
  await expect(dueno.getByRole("heading", { name: "Tu marca" })).toBeVisible();
  await expect(dueno.locator("#marca-nombre")).toHaveValue("Autos del Valle");
  await captura(dueno, "01-alta-tu-marca-vacio");

  const png = await logoDePrueba("#0b2447", "#ffffff", "#f28c28");
  await dueno.locator("#marca-logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
  const color = (cual: string, p = dueno) => p.getByTestId(`marca-color-${cual}`);
  await expect(color("fondo")).toHaveValue("#0b2447", { timeout: ESPERA });
  await expect(color("principal")).toHaveValue("#0b2447");
  await expect(color("detalle")).toHaveValue("#f28c28");
  await color("detalle").fill("#22aa66");
  expect(await fondoDe(dueno, '[data-testid="marca-vista-previa"] .cw-sello')).toBe("rgb(34, 170, 102)");
  await dueno.getByRole("button", { name: "Volver a los del logo" }).click();
  await expect(color("detalle")).toHaveValue("#f28c28");
  await dueno.locator("#marca-direccion").fill("Av. San Martín 1234, Neuquén");
  await dueno.locator("#marca-horarios").fill("Lunes a viernes de 9 a 19\nSábados de 9 a 13");
  await dueno.locator("#marca-instagram").fill("autos del valle");
  await dueno.getByLabel("Financiamos").check();
  await dueno.getByLabel("Tomamos usados").check();
  await dueno.getByTestId("marca-guardar").click();
  await expect(dueno.getByText("Usá solo el usuario de Instagram", { exact: false }).first()).toBeVisible({ timeout: ESPERA });
  await dueno.locator("#marca-instagram").fill("https://www.instagram.com/autosdelvalle/");
  await captura(dueno, "02-alta-tu-marca-con-logo");
  await dueno.setViewportSize({ width: 390, height: 844 });
  await sinDesborde(dueno, "el paso Tu marca a 390");
  await captura(dueno, "03-alta-tu-marca-celular");
  await dueno.setViewportSize({ width: 1280, height: 900 });
  await dueno.getByTestId("marca-guardar").click();
  await dueno.waitForURL(/\/onboarding\/connect-whatsapp/, { timeout: ESPERA });

  const { data: org } = await admin.from("organizations").select("display_name, settings, onboarding_state").eq("id", creds.orgId).single();
  const marca = (org!.settings as { branding: { accent_hex: string; logo_path: string } }).branding;
  expect(org!.display_name).toBe("Autos del Valle");
  expect(marca.accent_hex).toBe("#0b2447");
  expect(marca.logo_path).toContain(creds.orgId);
  expect((org!.onboarding_state as { marca: unknown }).marca).toEqual({});

  console.info("B. stock, entrega y publicación");
  execFileSync("pnpm", ["exec", "tsx", `${CARPETA}/qa-sembrar.mts`, "--stock"], { stdio: "inherit" });
  creds = leer();
  await dueno.goto(`${BASE}/app/products`);
  await dueno.getByTestId("editar-HLX").click();
  await dueno.getByTestId("ficha-tipo-de-precio").selectOption("entrega");
  await dueno.getByTestId("edicao-HLX").scrollIntoViewIfNeeded();
  await captura(dueno, "04-ficha-el-precio-es-entrega", false);
  await dueno.getByTestId("salvar-edicao").click();
  await expect
    .poll(async () => (await admin.from("catalog_vehicle_details").select("tipo_de_precio").eq("product_id", creds.productos.HLX!).single()).data?.tipo_de_precio, { timeout: ESPERA })
    .toBe("entrega");
  await dueno.getByTestId("catalogo-web-publicar").click();
  await dueno.getByTestId("catalogo-web-whatsapp").fill("+54 9 299 555-1234");
  await dueno.getByTestId("catalogo-web-salvar").click();
  await expect(dueno.getByText("Listo, el catálogo web quedó guardado.")).toBeVisible({ timeout: ESPERA });
  await expect(dueno.getByTestId("catalogo-web-aspecto")).toBeVisible();

  console.info("C. lo que ve el comprador");
  const compu = await abrir(1280);
  expect((await compu.goto(PAGINA))?.status()).toBe(200);
  expect(await fondoDe(compu, ".cw-cabecera")).toBe("rgb(11, 36, 71)");
  expect(await fondoDe(compu, ".cw-portada")).toBe("rgb(11, 36, 71)");
  expect(await fondoDe(compu, ".cw-sello")).toBe("rgb(242, 140, 40)");
  expect(await compu.locator(".cw").evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/manrope/i);
  await expect(compu.getByRole("img", { name: "Autos del Valle" })).toBeVisible();
  const autos = compu.locator(".cw-auto");
  await expect(autos).toHaveCount(5);
  await expect(autos.nth(0)).toContainText("Toyota Hilux");
  await expect(autos.nth(0)).toContainText("Nuevo ingreso");
  await expect(autos.nth(0)).toContainText("Entrega");
  await expect(autos.nth(0)).toContainText("$ 18.500.000");
  await expect(autos.nth(0)).toContainText("Único dueño");
  await expect(autos.nth(0)).toContainText("Cubiertas nuevas");
  await expect(autos.nth(0)).toContainText("4 fotos");
  await expect(autos.nth(1)).toContainText("0 km");
  await expect(autos.nth(1)).not.toContainText("Entrega");
  await expect(autos.nth(2)).toContainText("Consultar precio");
  await expect(autos.nth(2).locator(".cw-argumentos")).toHaveCount(0);
  const enlace = decodeURIComponent((await autos.nth(0).locator(".cw-whatsapp").getAttribute("href"))!);
  expect(enlace).toContain("wa.me/5492995551234");
  expect(enlace).toContain("Toyota Hilux SRV 2.8 4x4");
  expect(enlace).toContain(creds.productos.HLX!);
  await expect(compu.getByText("Garantía escrita")).toHaveCount(0);
  await expect(compu.getByRole("link", { name: "Cotizar mi usado" })).toHaveAttribute("href", /wa\.me/);
  await expect(compu.getByText("Av. San Martín 1234, Neuquén")).toBeVisible();
  await expect(compu.getByRole("link", { name: /@autosdelvalle/ })).toHaveAttribute("href", "https://www.instagram.com/autosdelvalle/");
  expect(await compu.locator('meta[property="og:image"]').getAttribute("content")).toContain("catalog-photos");
  expect(await compu.locator('link[rel="icon"]').first().getAttribute("href")).toContain("brand-logos");
  expect(await compu.locator('meta[name="theme-color"]').first().getAttribute("content")).toBe("#0b2447");
  await captura(compu, "05-catalogo-compu");
  await compu.getByRole("searchbox").fill("toyota");
  await expect(autos).toHaveCount(2);
  await compu.getByRole("searchbox").fill("ferrari");
  await compu.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(autos).toHaveCount(5);
  await compu.getByRole("button", { name: "0 km" }).click();
  await expect(autos).toHaveCount(1);
  await compu.getByRole("button", { name: "Todos" }).click();
  await compu.getByLabel("Ordenar por").selectOption("precio_asc");
  await expect(autos.nth(0)).toContainText("Gol Trend");

  await compu.goto(`${PAGINA}/${creds.productos.HLX}`);
  await expect(compu.locator(".cw-lado")).toContainText("Con saldo a financiar");
  await compu.getByRole("button", { name: "Foto siguiente" }).click();
  await expect(compu.locator(".cw-fotos .cw-cuantas")).toHaveText("2/4");
  await compu.getByRole("button", { name: "Foto anterior" }).click();
  await expect(compu.locator(".cw-fotos .cw-cuantas")).toHaveText("1/4");
  await expect(compu.getByRole("heading", { name: "También te puede interesar" })).toBeVisible();
  await expect(compu.locator(".cw-otros .cw-auto")).toHaveCount(3);
  await expect(compu.locator(".cw-otros")).not.toContainText("Hilux");
  await compu.waitForTimeout(500); // que termine de deslizar
  await captura(compu, "06-ficha-compu");

  await admin.from("catalog_vehicle_details").update({ estado: "vendido" } as never).eq("product_id", creds.productos.CRN!);
  await compu.goto(`${PAGINA}/${creds.productos.CRN}`);
  await expect(compu.getByRole("heading", { name: "Este auto ya no está disponible" })).toBeVisible();
  await expect(compu.getByText("Cronos")).toHaveCount(0);
  expect(await compu.locator('meta[name="robots"]').getAttribute("content")).toContain("noindex");
  await captura(compu, "07-auto-vendido");
  const malo = await abrir(1280);
  expect((await malo.goto(`${BASE}/catalogo/agencia-que-no-existe`))?.status()).toBe(404);
  await malo.context().close();

  console.info("D. celular, tableta y anchos justos");
  for (const ancho of [320, 390, 768, 1280]) {
    const p = await abrir(ancho);
    for (const [cual, url] of [["lista", PAGINA], ["ficha", `${PAGINA}/${creds.productos.HLX}`], ["nombre largo", `${PAGINA}/${creds.productos.GOL}`]] as const) {
      await p.goto(url);
      await sinDesborde(p, `${cual} a ${ancho}`);
      if (ancho >= 500) continue;
      // Lo que se toca con el dedo mide al menos 44 px de alto.
      const bajos = await p.locator(".cw-whatsapp:visible, .cw-boton:visible, .cw-filtros button, .cw-buscar input, .cw-buscar select, .cw-flecha").evaluateAll(
        (es) => es.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.className || e.tagName),
      );
      expect(bajos).toEqual([]);
      await expect(p.locator(".cw-fija .cw-whatsapp")).toBeInViewport();
      if (ancho === 390 && cual !== "nombre largo") {
        await captura(p, `08-${cual}-celular-primera-pantalla`, false);
        await captura(p, `09-${cual}-celular`);
      }
    }
    await p.context().close();
  }

  console.info("E. la agencia ya operando");
  await dueno.goto(`${BASE}/app/settings/marca`);
  await dueno.getByRole("link", { name: "Editar logo, colores y datos del catálogo web" }).click();
  await dueno.waitForURL(/\/app\/products\/aspecto/, { timeout: ESPERA });
  await expect(dueno.locator("#marca-direccion")).toHaveValue("Av. San Martín 1234, Neuquén");
  await color("detalle").fill("#00aa88");
  await dueno.getByRole("button", { name: "Sacar los colores del logo" }).click();
  await expect(color("detalle")).toHaveValue("#f28c28", { timeout: ESPERA });
  await color("fondo").fill("#ffffff");
  await dueno.getByLabel("Damos garantía escrita").check();
  await captura(dueno, "10-agencia-operando-edita");
  await dueno.getByTestId("marca-guardar").click();
  await expect(dueno.getByText("Listo, la marca quedó guardada.")).toBeVisible({ timeout: ESPERA });
  await compu.goto(PAGINA);
  expect(await fondoDe(compu, ".cw-cabecera")).toBe("rgb(255, 255, 255)");
  await expect(compu.getByText("Garantía escrita")).toBeVisible();

  const vendedor = await entrar(creds.vendedor);
  await vendedor.goto(`${BASE}/app/products/aspecto`);
  await vendedor.waitForURL(/\/app\/products$/, { timeout: ESPERA });
  await expect(vendedor.getByTestId("catalogo-web")).toBeVisible();
  await expect(vendedor.getByTestId("catalogo-web-aspecto")).toHaveCount(0);
  const previos = errores.length;
  const estado = await vendedor.evaluate(async () =>
    (await fetch("/api/v1/autoventa/marca", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nombre: "Otro nombre" }) })).status,
  );
  expect(estado).toBe(403);
  errores.splice(previos); // el 403 pedido a propósito

  // Los 404 y el 422 provocados arriba salen en la consola; cualquier otro error reprueba.
  const reales = errores.filter((e) => !/status of (404|422)/.test(e));
  expect(reales).toEqual([]);
  console.info("OK");
} finally {
  await navegador.close();
}
