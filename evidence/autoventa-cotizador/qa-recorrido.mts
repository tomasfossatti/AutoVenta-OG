/**
 * FORK AUTOVENTA: PRUEBA POR PANTALLA del cotizador y la precalificación, en local,
 * con la fuente simulada, el agente de verdad (DeepSeek) y un WhatsApp de mentira.
 *
 *   1. un cliente pregunta por cuotas, contesta cuánto entrega y recibe las cuotas;
 *   2. pregunta si se lo aprueban, autoriza con su DNI y queda la consulta pedida;
 *   3. el VENDEDOR la ve en el negocio, mira el DNI, carga "Pre-aprobada" y el
 *      cliente recibe el mensaje de plantilla;
 *   4. otra consulta termina en "No aprobada": el cliente no recibe nada;
 *   5. un auto que la fuente no conoce pasa al vendedor sin ningún número;
 *   6. la otra agencia no ve ni toca nada de esto;
 *   7. el ADMINISTRADOR carga las credenciales de la financiera, que no vuelven a
 *      la pantalla, y el vendedor no entra;
 *   8. la misma sección en el celular (390 px), sin scroll lateral;
 *   9. la herramienta directa da lo mismo que recibió el cliente.
 *
 *   pnpm exec tsx evidence/autoventa-cotizador/waha-de-mentira.mts   (aparte)
 *   pnpm dev  y  pnpm worker   (aparte, con AUTOVENTA_COTIZADOR=simulado)
 *   PW_CHROMIUM=/opt/pw-browsers/chromium pnpm exec tsx --env-file=.env.local evidence/autoventa-cotizador/qa-recorrido.mts
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

import { chromium, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { autoventaCotizarCuotas } from "@/lib/mcp/tools/autoventa";

const BASE = "http://localhost:3000";
const PASTA = "evidence/autoventa-cotizador";
interface Agencia { orgId: string; sesion: string; token: string; admin: string; vendedor: string }
const creds = JSON.parse(readFileSync(`${PASTA}/.qa-creds.json`, "utf8")) as { clave: string; a: Agencia; b: Agencia };
// Solo para LEER lo que la pantalla no muestra; toda acción es por pantalla o por WhatsApp.
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const ESPERA = 45_000;
const ok = (que: string) => console.info("  ✔", que);

const recibidos = (telefono: string): string[] =>
  readFileSync(`${PASTA}/.enviados.jsonl`, "utf8").split("\n").filter(Boolean)
    .map((l) => JSON.parse(l) as { chatId: string; text: string }).filter((m) => m.chatId.startsWith(telefono)).map((m) => m.text);

/** El cliente escribe por la misma puerta que usa WAHA; devuelve lo que recibió después. */
async function escribe(telefono: string, texto: string, espera?: RegExp): Promise<string[]> {
  const antes = recibidos(telefono).length;
  const r = await fetch(`${BASE}/api/v1/webhooks/waha/${creds.a.token}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      event: "message", session: creds.a.sesion,
      payload: { id: `false_${telefono}@c.us_3EB0${randomBytes(8).toString("hex").toUpperCase()}`, from: `${telefono}@c.us`, fromMe: false, body: texto, timestamp: Math.floor(Date.now() / 1000), _data: { notifyName: `Cliente ${telefono.slice(-4)}` } },
    }),
  });
  expect(r.status).toBe(200);
  const nuevos = () => recibidos(telefono).slice(antes);
  await expect.poll(() => nuevos().join("\n"), { timeout: ESPERA }).toMatch(espera ?? /\S/);
  console.info(`  cliente ${telefono.slice(6, 9)}: ${texto}`);
  for (const m of nuevos()) console.info(`  agencia: ${m.replace(/\n/g, "\n           ")}`);
  return nuevos();
}

async function negocioDe(telefono: string): Promise<string> {
  const { data } = await db.from("crm_leads").select("id, contacts!inner(phone_number)").eq("organization_id", creds.a.orgId).like("contacts.phone_number", `%${telefono.slice(-10)}`).single();
  return (data as { id: string }).id;
}
async function entrar(page: Page, email: string) {
  await page.goto(`${BASE}/login`);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(creds.clave);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/app(\/|$)/, { timeout: ESPERA });
}
async function foto(page: Page, nombre: string) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${PASTA}/${nombre}.png` });
}
async function abrirNegocio(page: Page, id: string) {
  await page.goto(`${BASE}/app/leads/${id}/pagina`);
  const seccion = page.getByTestId("financiacion-del-negocio");
  await expect(seccion).toBeVisible({ timeout: ESPERA });
  await seccion.scrollIntoViewIfNeeded();
  return seccion;
}

const corrida = String(Date.now()).slice(-4);
const [c1, c2, c3] = ["1", "2", "3"].map((n) => `54929955${n}${corrida}0`.slice(0, 13)) as [string, string, string];
const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const ventana = (movil = false) =>
  navegador.newContext({ viewport: movil ? { width: 390, height: 844 } : { width: 1280, height: 900 }, deviceScaleFactor: 2, locale: "es-AR" }).then((c) => c.newPage());

// Los otros dos clientes escriben al mismo tiempo: tres conversaciones a la vez no se mezclan.
const segundo = (async () => {
  await escribe(c2, "Buenas, cuánto pagaría por mes la Strada Volcano financiando 25 millones?", /60 meses: \$1\.250\.000/);
  await escribe(c2, "me fijás si me dan el crédito?", /ACEPTO/);
  await escribe(c2, "acepto, mi dni es 28.456.789", /quedó pedida/);
})();
const tercero = escribe(c3, "Hola, el Gol Trend 2019 en cuotas cuánto queda? entrego 10 millones");
for (const p of [segundo, tercero]) p.catch(() => undefined);

console.info("1. Pregunta por cuotas");
await escribe(c1, "Hola! cuánto quedan las cuotas de la Strada Volcano?");
const cuotas = (await escribe(c1, "Tengo 20 millones para entregar", /60 meses/)).join("\n");
expect(cuotas).toContain("[PRUEBA: valores inventados]");
expect(cuotas).toMatch(/financiando \$ ?30\.000\.000/i);
for (const n of ["12 meses: $3.500.000", "24 meses: $2.250.000", "36 meses: $1.833.333", "48 meses: $1.625.000", "60 meses: $1.500.000"]) expect(cuotas).toContain(n);
expect(cuotas).toContain("sujetos a la aprobación del crédito");
ok("las cuotas son las de la fuente, con la entrega descontada por el código");

console.info("2. Pide la precalificación");
await escribe(c1, "Y me lo aprueban?", /ACEPTO/);
await escribe(c1, "ACEPTO, 30123456", /quedó pedida/);
const n1 = await negocioDe(c1);
const { data: pedidas } = await db.from("autoventa_precalificaciones").select("*").eq("lead_id", n1);
expect(pedidas).toHaveLength(1);
expect(JSON.stringify(pedidas)).not.toContain("30123456");
ok("queda una consulta pendiente, sin copiar el DNI");

console.info("3. El vendedor carga el resultado");
const vendedor = await ventana();
await entrar(vendedor, creds.a.vendedor);
let seccion = await abrirNegocio(vendedor, n1);
await expect(seccion.getByTestId("financiacion-cotizacion").first()).toContainText("30.000.000");
await expect(seccion).not.toContainText("30123456");
await foto(vendedor, "01-vendedor-ve-la-consulta-pendiente");
await seccion.getByTestId("precalificacion-ver-dni").click();
await expect(seccion.getByTestId("precalificacion-dni")).toContainText(/30\.?123\.?456/);
await seccion.getByTestId("precalificacion-resultado").selectOption("pre_aprobada");
await expect(seccion.getByTestId("precalificacion-vista-previa")).toBeVisible();
await foto(vendedor, "02-vendedor-elige-el-resultado");
const antes = recibidos(c1).length;
await seccion.getByTestId("precalificacion-guardar").click();
await expect.poll(() => recibidos(c1).length, { timeout: ESPERA }).toBeGreaterThan(antes);
console.info(`  agencia: ${recibidos(c1).at(-1)}`);
await expect(seccion.getByTestId("precalificacion-guardar")).toHaveCount(0);
await foto(vendedor, "03-resultado-enviado");
ok("el cliente recibe la plantilla por WhatsApp");

console.info("4. No aprobada: el cliente no recibe nada");
await segundo;
seccion = await abrirNegocio(vendedor, await negocioDe(c2));
await seccion.getByTestId("precalificacion-resultado").selectOption("no_aprobada");
await foto(vendedor, "04-no-aprobada-no-manda-nada");
const antes2 = recibidos(c2).length;
await seccion.getByTestId("precalificacion-guardar").click();
await expect(seccion.getByTestId("precalificacion-guardar")).toHaveCount(0, { timeout: ESPERA });
await vendedor.waitForTimeout(4_000);
expect(recibidos(c2).length).toBe(antes2);
ok("queda cargada y no sale ningún mensaje");

console.info("5. Un auto que la fuente no conoce");
const sinNumeros = (await tercero).join("\n");
// El precio y los kilómetros son del stock, y la entrega la dijo el cliente: esos números sí pueden estar.
const ajenos = sinNumeros.replace(/72(\.000| mil)|17\.500\.000|10\.000\.000|\b10 (millones|palos)/g, "");
expect(ajenos).not.toMatch(/\d[\d.]{4,}|\d+\s*(cuotas|meses|mil\b|millones|palos)|%/);
await expect.poll(async () => {
  const { data } = await db.from("agent_inbox_items").select("kind").eq("organization_id", creds.a.orgId).eq("kind", "handoff");
  return data?.length ?? 0;
}, { timeout: ESPERA }).toBeGreaterThan(0);
ok("pasa al vendedor sin mostrar números");

console.info("6. La otra agencia");
const otra = await ventana();
await entrar(otra, creds.b.admin);
for (const pedido of [
  otra.request.get(`${BASE}/api/v1/leads/${n1}/financiacion`),
  otra.request.post(`${BASE}/api/v1/leads/${n1}/financiacion/${(pedidas as { id: string }[])[0]!.id}`),
  otra.request.patch(`${BASE}/api/v1/leads/${n1}/financiacion/${(pedidas as { id: string }[])[0]!.id}`, { data: { accion: "cancelar" } }),
]) {
  const r = await pedido;
  expect([403, 404, 422]).toContain(r.status());
  expect(await r.text()).not.toContain("30123456");
}
ok("no ve la financiación, ni el DNI, ni puede cambiar nada");

console.info("7. Las credenciales de la financiera");
await vendedor.goto(`${BASE}/app/settings/financiera`);
await expect(vendedor.getByTestId("financiera-form")).toHaveCount(0);
const administrador = await ventana();
await entrar(administrador, creds.a.admin);
await administrador.goto(`${BASE}/app/settings`);
await administrador.getByRole("link", { name: /Financiera/ }).first().click();
const formulario = administrador.getByTestId("financiera-form");
await expect(formulario).toBeVisible({ timeout: ESPERA });
await administrador.getByLabel("Usuario de Decreditos").fill("usuario-inventado");
await administrador.getByLabel("Contraseña").fill("clave-inventada-123");
await administrador.getByRole("switch").click();
await formulario.getByRole("button", { name: "Guardar" }).click();
await expect(administrador.getByTestId("financiera-estado")).toContainText("Credenciales cargadas", { timeout: ESPERA });
await administrador.reload();
await expect(administrador.getByTestId("financiera-estado")).toContainText("Credenciales cargadas", { timeout: ESPERA });
expect(await administrador.content()).not.toMatch(/usuario-inventado|clave-inventada/);
await foto(administrador, "05-credenciales-de-la-financiera");
expect((await otra.request.get(`${BASE}/api/v1/autoventa/financiera`)).status()).toBe(200);
expect((await (await otra.request.get(`${BASE}/api/v1/autoventa/financiera`)).json()).data.cargada).toBe(false);
ok("quedan guardadas, no vuelven a la pantalla y la otra agencia sigue sin nada");

console.info("8. En el celular");
const celular = await ventana(true);
await entrar(celular, creds.a.vendedor);
await abrirNegocio(celular, n1);
expect(await celular.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
await foto(celular, "06-celular");
ok("sin scroll lateral");

console.info("9. La herramienta directa, con los mismos datos que dijo el cliente");
const directa = async (telefono: string, datos: Record<string, unknown>) =>
  (await autoventaCotizarCuotas.handler({ lead_id: await negocioDe(telefono), ...datos } as never, {
    organizationId: creds.a.orgId, role: "agent", actor: { type: "agent", id: null }, apiTokenId: "", requestId: "qa-recorrido", supabase: db,
  } as never)) as { cotizada: boolean; mensaje?: string; motivo?: string };
const enPesos = (t: string) => [...new Set(t.match(/\$[\d.]+\d/g))].sort();
const par = await directa(c1, { codigo: "STR-1", entrega: 20_000_000 });
expect(par.cotizada).toBe(true);
// El agente puede repetir la entrega; ninguna otra diferencia.
expect(enPesos(cuotas.replace(/\$ /g, "$")).filter((n) => n !== "$20.000.000")).toEqual(enPesos(par.mensaje!));
const parSinModelo = await directa(c3, { codigo: "GOL-1", entrega: 10_000_000 });
expect(parSinModelo.cotizada).toBe(false);
expect(parSinModelo.mensaje).toBeUndefined();
ok(`el agente y la herramienta coinciden (y el Gol tampoco se cotiza: ${parSinModelo.motivo})`);

await navegador.close();
console.info("RECORRIDO COMPLETO");
