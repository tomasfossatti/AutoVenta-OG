/**
 * FORK AUTOVENTA — PRUEBA EN PANTALLA de Marketplace, fase 1, contra `next build` +
 * `next start` y Supabase local, con agencias, autos y teléfonos inventados y sin
 * claves de IA ni WhatsApp. No toca Facebook.
 *
 *   A. falta el WhatsApp: el vendedor no puede descargar ni registrar; el gerente lo carga;
 *   B. el vendedor completa dos datos, ajusta portada y texto, copia, descarga el ZIP y registra;
 *   C. un auto en entrega, uno en dólares y uno sin datos;
 *   D. el gerente lo marca vendido y pasa a "Para dar de baja"; también uno borrado del stock;
 *   E. otra agencia no llega a nada; dos registros a la vez dejan uno solo; una versión vieja no pisa;
 *   F. sin desborde lateral ni errores de consola.
 *
 *   bash evidence/autoventa-marketplace/correr.sh
 */
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { unzipSync } from "fflate";

const BASE = process.env.NEXT_PUBLIC_APP_URL!;
const CARPETA = "evidence/autoventa-marketplace";
const ESPERA = 20_000;
const TELEFONO = "+54 9 299 000-0000";
const LINK = "https://wa.me/5492990000000";
const RUTA = "/api/v1/autoventa/marketplace";
const creds = JSON.parse(readFileSync(join(tmpdir(), "qa-autoventa-marketplace.json"), "utf8")) as {
  senha: string; gerente: string; vendedor: string; otra: string; orgId: string; productos: Record<string, string>;
};
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const errores: string[] = [];

const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
async function entrar(email: string): Promise<Page> {
  const contexto = await navegador.newContext({
    viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, locale: "es-AR", acceptDownloads: true,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const p = await contexto.newPage();
  p.setDefaultTimeout(ESPERA);
  p.on("console", (m) => m.type() === "error" && errores.push(`${p.url()} · ${m.text()}`));
  p.on("pageerror", (e) => errores.push(`${p.url()} · ${e.message}`));
  await p.goto(`${BASE}/login`);
  await p.locator("#email").fill(email);
  await p.locator("#password").fill(creds.senha);
  await p.locator('button[type="submit"]').click();
  await p.waitForURL(/\/app(\/|$)/, { timeout: ESPERA });
  return p;
}
const captura = async (p: Page, nombre: string) => {
  // La pantalla se desplaza por dentro: se agranda la ventana para verla entera.
  const alto = await p.getByRole("heading", { name: "Marketplace", level: 1 }).evaluate((h) => h.closest("header")!.parentElement!.scrollHeight);
  await p.setViewportSize({ width: 1360, height: Math.max(900, alto + 80) });
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${CARPETA}/${nombre}.jpg`, type: "jpeg", quality: 72 });
  await p.setViewportSize({ width: 1360, height: 900 });
  console.info("  captura", nombre);
};
const portadaLista = (p: Page) =>
  expect.poll(() => p.getByTestId("marketplace-portada").evaluate((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth), { timeout: ESPERA }).toBe(1080);
const abrir = async (p: Page, titulo: string) => {
  await p.getByRole("button", { name: titulo }).click();
  await expect(p.getByTestId("marketplace-unidad").getByRole("heading", { name: titulo, level: 2 })).toBeVisible({ timeout: ESPERA });
};
/** Con la sesión del navegador, como lo haría cualquiera desde la consola. */
const pedir = (p: Page, metodo: string, ruta: string, cuerpo?: unknown) =>
  p.evaluate(
    async ([m, r, c]) => {
      const res = await fetch(r as string, { method: m as string, headers: { "content-type": "application/json" }, body: c ? JSON.stringify(c) : undefined });
      const texto = await res.text();
      return { status: res.status, cuerpo: texto.startsWith("{") ? JSON.parse(texto) : null };
    },
    [metodo, ruta, cuerpo] as const,
  );
const registros = async () =>
  (await admin.from("autoventa_marketplace").select("*").eq("organization_id", creds.orgId).order("created_at")).data ?? [];

try {
  console.info("A. falta el WhatsApp de ventas");
  const vendedor = await entrar(creds.vendedor);
  await vendedor.goto(`${BASE}/app/crm`);
  await vendedor.getByRole("link", { name: /Marketplace/ }).first().click();
  await vendedor.waitForURL(/\/app\/marketplace/);
  await abrir(vendedor, "Toyota Hilux SRV 2.8 4x4 2021");
  const faltan = vendedor.getByTestId("marketplace-faltantes");
  await expect(faltan).toContainText("WhatsApp de ventas");
  await expect(faltan).toContainText("Pedíselo a un gerente.");
  await expect(vendedor.getByRole("button", { name: "Descargar fotos y texto" })).toBeDisabled();
  await expect(vendedor.getByRole("button", { name: "Registrar publicación" })).toBeDisabled();
  expect((await pedir(vendedor, "GET", `${RUTA}/${creds.productos.HLX}/descarga`)).status).toBe(422);
  await portadaLista(vendedor);
  await captura(vendedor, "01-falta-el-whatsapp");

  const gerente = await entrar(creds.gerente);
  await gerente.goto(`${BASE}/app/settings/ficha-de-la-agencia`);
  const campo = gerente.getByLabel("WhatsApp de ventas");
  await campo.fill(TELEFONO);
  await campo.locator("xpath=ancestor::details[1]").getByRole("button", { name: /Guardar/ }).click();
  await expect(gerente.getByText("Sección guardada.").first()).toBeVisible();

  console.info("B. el vendedor prepara, descarga y registra");
  await vendedor.reload();
  await abrir(vendedor, "Toyota Hilux SRV 2.8 4x4 2021");
  await expect(vendedor.getByTestId("marketplace-descripcion")).toContainText(LINK);
  await vendedor.getByTestId("marketplace-completar-carroceria").selectOption("pickup");
  await vendedor.getByTestId("marketplace-completar-transmision").selectOption("automatica");
  await vendedor.getByRole("button", { name: "Guardar datos" }).click();
  await expect(vendedor.getByTestId("marketplace-campo-carroceria")).toContainText("Pickup");
  await expect(vendedor.getByTestId("marketplace-campo-transmision")).toContainText("Automática");
  // Un dato que ya está cargado no se pisa desde acá.
  expect((await pedir(vendedor, "PATCH", `${RUTA}/${creds.productos.HLX}`, { accion: "completar", carroceria: "sedan" })).status).toBe(409);

  await vendedor.getByRole("button", { name: "Copiar: Precio" }).click();
  expect(await vendedor.evaluate(() => navigator.clipboard.readText())).toBe("38500000");
  await vendedor.getByRole("button", { name: "Foto 3" }).click();
  await expect(vendedor.getByRole("button", { name: "Foto 3" })).toHaveAttribute("aria-pressed", "true");
  await portadaLista(vendedor);
  await vendedor.getByTestId("marketplace-luz").selectOption("original");
  await expect(vendedor.getByTestId("marketplace-luz")).toBeEnabled();

  await vendedor.getByRole("button", { name: "Editar texto" }).click();
  await vendedor.getByLabel(/El precio y el WhatsApp se agregan solos/).fill("Hilux SRV impecable, con 40.000 km. Sale $ 35.000.000.");
  await vendedor.getByRole("button", { name: "Guardar texto" }).click();
  const avisos = vendedor.getByTestId("marketplace-avisos");
  await expect(avisos).toContainText("Tiene un importe que no es el precio de la unidad");
  await expect(avisos).toContainText("Tiene kilómetros que no son los de la unidad");
  await expect(vendedor.getByTestId("marketplace-descripcion")).toContainText(LINK);
  await captura(vendedor, "02-avisa-lo-que-no-coincide");
  await vendedor.getByRole("button", { name: "Volver al texto automático" }).click();
  await expect(avisos).toHaveCount(0);
  await expect(vendedor.getByTestId("marketplace-descripcion")).toContainText("• Kilómetros: 62.000");
  await portadaLista(vendedor);
  await captura(vendedor, "03-lista-para-publicar");

  const [bajada] = await Promise.all([
    vendedor.waitForEvent("download"),
    vendedor.getByRole("button", { name: "Descargar fotos y texto" }).click(),
  ]);
  expect(bajada.suggestedFilename()).toBe("toyota-hilux-srv-2-8-4x4-2021.zip");
  const zip = unzipSync(new Uint8Array(readFileSync((await bajada.path())!)));
  expect(Object.keys(zip)).toEqual(["01-portada.png", "02-foto.jpg", "03-foto.jpg", "04-foto.jpg", "datos.txt"]);
  const datos = Buffer.from(zip["datos.txt"]!).toString("utf8");
  for (const parte of ["Precio: 38500000", "Tipo de combustible: Diésel", "Millaje: 62000", LINK]) expect(datos).toContain(parte);
  const { data: fotos } = await admin.from("catalog_products").select("fotos").eq("id", creds.productos.HLX).single();
  const original = await admin.storage.from("catalog-photos").download(fotos!.fotos[2]);
  expect(Buffer.from(zip["04-foto.jpg"]!).equals(Buffer.from(await original.data!.arrayBuffer())), "la foto original no cambia").toBe(true);

  await vendedor.getByLabel("Perfil de Facebook").fill("Vendedor QA");
  await vendedor.getByLabel("Link de la publicación (opcional)").fill("https://facebook.com.sitio.invalid/x");
  await vendedor.getByRole("button", { name: "Registrar publicación" }).click();
  await expect(vendedor.getByText("El link tiene que ser de facebook.com y empezar con https.").first()).toBeVisible();
  await vendedor.getByLabel("Link de la publicación (opcional)").fill("https://www.facebook.com/marketplace/item/000");
  await vendedor.getByRole("button", { name: "Registrar publicación" }).click();
  await expect(vendedor.getByTestId("marketplace-publicadas")).toContainText("Toyota Hilux");
  await expect(vendedor.getByTestId("marketplace-publicadas")).toContainText("En revisión");
  await vendedor.getByLabel("Cómo quedó").selectOption("publicada");
  await vendedor.getByRole("button", { name: "Actualizar registro" }).click();
  await expect(vendedor.getByTestId("marketplace-publicadas")).toContainText("Publicada");
  await captura(vendedor, "04-publicada");

  console.info("C. entrega, dólares y sin datos");
  await abrir(vendedor, "Volkswagen Gol Trend 1.6 2018");
  await expect(vendedor.getByTestId("marketplace-descripcion")).toContainText("es la entrega. El saldo se financia.");
  await portadaLista(vendedor);
  await captura(vendedor, "05-precio-de-entrega");
  await abrir(vendedor, "Volkswagen Amarok V6 Extreme 2026");
  await expect(vendedor.getByTestId("marketplace-unidad")).toContainText("El precio está en dólares.");
  await expect(vendedor.getByTestId("marketplace-descripcion")).toContainText("US$");
  await abrir(vendedor, "Toyota Etios 2019");
  await expect(faltan).toContainText("Kilometraje");
  await expect(faltan).toContainText("Precio");
  await expect(faltan).toContainText("Fotos");
  await captura(vendedor, "06-faltan-datos");

  console.info("D. se vende y hay que darla de baja");
  await gerente.goto(`${BASE}/app/products`);
  await gerente.getByTestId("editar-HLX").click();
  await gerente.getByTestId("ficha-estado").selectOption("vendido");
  await expect(gerente.getByTestId("ficha-carroceria")).toHaveValue("pickup");
  await gerente.getByTestId("salvar-edicao").click();
  await expect(gerente.getByTestId("produto-HLX")).toContainText("Vendido");
  await pedir(vendedor, "PATCH", `${RUTA}/${creds.productos.AMK}`, { accion: "registrar", updated_at: null, estado: "publicada", perfil: "Vendedor QA" });
  await admin.from("catalog_products").delete().eq("id", creds.productos.AMK!);
  await vendedor.reload();
  const baja = vendedor.getByTestId("marketplace-baja");
  await expect(baja).toContainText("Vendido");
  await expect(baja).toContainText("Borrada del stock");
  await captura(vendedor, "07-para-dar-de-baja");
  for (const titulo of ["Toyota Hilux", "Volkswagen Amarok"]) {
    await baja.locator("li", { hasText: titulo }).getByRole("button", { name: "Ya la borré de Facebook" }).click();
    await vendedor.getByRole("button", { name: "Sí, ya la borré" }).click();
    await expect(vendedor.getByTestId("marketplace-baja").locator("li", { hasText: titulo })).toHaveCount(0);
  }
  expect((await registros()).filter((r) => r.estado === "dada_de_baja" && r.baja_en)).toHaveLength(2);

  console.info("E. aislamiento, duplicados y versiones");
  const gol = `${RUTA}/${creds.productos.GOL}`;
  const otra = await entrar(creds.otra);
  expect((await pedir(otra, "GET", RUTA)).cuerpo.data.unidades).toEqual([]);
  for (const [m, r, c] of [["GET", gol], ["GET", `${gol}/portada`], ["GET", `${gol}/descarga`], ["PATCH", gol, { accion: "completar", carroceria: "suv" }]] as const) {
    expect((await pedir(otra, m, r, c)).status, `${m} ${r}`).toBe(404);
  }
  const registrar = { accion: "registrar", updated_at: null, estado: "en_revision", perfil: "Vendedor QA" };
  const dos = await Promise.all([pedir(vendedor, "PATCH", gol, registrar), pedir(gerente, "PATCH", gol, registrar)]);
  expect(dos.map((r) => r.status).sort()).toEqual([200, 409]);
  const delGol = (await registros()).filter((r) => r.product_id === creds.productos.GOL);
  expect(delGol).toHaveLength(1);
  expect((await pedir(vendedor, "PATCH", gol, { ...registrar, updated_at: "2020-01-01T00:00:00+00:00" })).status).toBe(409);
  expect((await pedir(otra, "POST", `${RUTA}/bajas`, { id: delGol[0]!.id, updated_at: delGol[0]!.updated_at })).status).toBe(409);
  const { data: huellas } = await admin.from("api_audit_log").select("action").eq("organization_id", creds.orgId).like("action", "autoventa_marketplace.%");
  expect([...new Set(huellas!.map((h) => h.action))].sort()).toEqual([
    "autoventa_marketplace.prepared", "autoventa_marketplace.registered", "autoventa_marketplace.taken_down", "autoventa_marketplace.vehicle_completed",
  ]);

  console.info("F. anchos y consola");
  await vendedor.reload();
  await abrir(vendedor, "Volkswagen Gol Trend 1.6 2018");
  for (const width of [1360, 1024, 768, 390]) {
    await vendedor.setViewportSize({ width, height: 900 });
    const sobra = await vendedor.evaluate(() => {
      const caja = document.querySelector('[data-testid="marketplace-unidad"]')!.closest(".overflow-y-auto")!;
      return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, caja.scrollWidth - caja.clientWidth);
    });
    expect(sobra, `desborde lateral en ${width}`).toBeLessThanOrEqual(0);
  }
  // No son fallas: los 4xx que se provocaron a propósito, y el tiempo real, que esta base local
  // levanta apagado (la pantalla no lo usa).
  const propias = errores.filter((e) => !/status of (404|409|422)|\/realtime\/v1\/websocket/.test(e));
  expect(propias).toEqual([]);
  console.info("RECORRIDO COMPLETO");
} finally {
  await navegador.close();
}
