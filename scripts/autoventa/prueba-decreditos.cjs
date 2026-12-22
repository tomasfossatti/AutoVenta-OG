/**
 * PRUEBA del simulador prendario de Decreditos (no es parte del producto).
 *
 * Abre Chrome con un perfil propio. La persona inicia sesión y hace una
 * simulación a mano, mientras el programa anota la ESTRUCTURA de la página:
 * nombres de campos, direcciones que consulta y nombres de los datos que
 * responde. No anota valores (ni contraseña, DNI, nombres o montos) y no hace
 * clic en nada. El resultado queda en informe-decreditos.json.
 *
 * Uso: npm install playwright-core && node prueba-decreditos.cjs
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright-core");

const URL_INICIO = process.env.PRUEBA_URL || "https://agencias2.decreditos.com/simulacion/grid";
const DOMINIO = new RegExp(process.env.PRUEBA_DOMINIO || "(^|\\.)decreditos\\.com$");
const PERFIL = process.env.PRUEBA_PERFIL || path.join(os.homedir(), ".autoventa-decreditos");
const SALIDA = path.resolve("informe-decreditos.json");

const informe = {
  fecha: new Date().toISOString(),
  navegador_automatizado_aceptado: null,
  sesion_ya_iniciada_al_abrir: null,
  llamadas: {},
  campos: {},
  botones: {},
  sesion: {},
};

const guardar = () => fs.writeFileSync(SALIDA, JSON.stringify(informe, null, 2));
const sinNumeros = (texto) => String(texto).replace(/\d/g, "#");

/** La dirección sin identificadores: solo nombres de tramo y de parámetro. */
function direccion(url) {
  const u = new URL(url);
  const tramos = u.pathname.split("/").map((t) => (/\d{3,}|.{25,}|@/.test(t) ? ":id" : t));
  const parametros = [...u.searchParams.keys()].map(sinNumeros);
  return u.host + tramos.join("/") + (parametros.length ? `?${parametros.join("&")}` : "");
}

/** Forma de un JSON: nombres y tipos, nunca valores. */
function forma(valor, nivel = 0) {
  if (valor === null) return "null";
  if (Array.isArray(valor)) return valor.length ? [forma(valor[0], nivel + 1)] : [];
  if (typeof valor !== "object") return typeof valor;
  if (nivel > 5) return "object";
  return Object.fromEntries(
    Object.entries(valor)
      .slice(0, 80)
      .map(([clave, v]) => [sinNumeros(clave), forma(v, nivel + 1)]),
  );
}

function formaDeTexto(texto) {
  if (!texto) return null;
  try {
    return forma(JSON.parse(texto));
  } catch {
    return "no es JSON";
  }
}

async function anotarRespuesta(respuesta) {
  const pedido = respuesta.request();
  const esPrincipal = pedido.resourceType() === "document";
  if (!esPrincipal && !["xhr", "fetch"].includes(pedido.resourceType())) return;
  if (!DOMINIO.test(new URL(respuesta.url()).hostname)) return;
  if (esPrincipal && informe.navegador_automatizado_aceptado === null) {
    informe.navegador_automatizado_aceptado = respuesta.status() < 400;
    console.log(`La página respondió ${respuesta.status()}.`);
  }
  const clave = `${pedido.method()} ${direccion(respuesta.url())}`;
  const cabeceras = await pedido.allHeaders().catch(() => ({}));
  const cuerpo = await respuesta.text().catch(() => "");
  informe.llamadas[clave] = {
    estado: respuesta.status(),
    usa_authorization: Boolean(cabeceras.authorization),
    envia: formaDeTexto(pedido.postData()),
    recibe: esPrincipal ? null : formaDeTexto(cuerpo),
  };
  guardar();
}

/** Corre dentro de la página. Lee atributos y rótulos, nunca `value`. */
function leerPantalla() {
  const limpio = (t) => (t || "").replace(/\s+/g, " ").trim();
  const rotulo = (el) => {
    const directo = el.labels?.[0]?.textContent || el.getAttribute("aria-label");
    if (directo) return limpio(directo).slice(0, 40);
    let padre = el.parentElement;
    for (let i = 0; i < 4 && padre; i += 1, padre = padre.parentElement) {
      const t = limpio(padre.querySelector("label, legend")?.textContent);
      if (t) return t.slice(0, 40);
    }
    return "";
  };
  const visibles = (selector) =>
    [...document.querySelectorAll(selector)].filter((el) => el.getClientRects().length);
  return {
    campos: visibles("input, select, textarea, [role=combobox], [role=radio]").map((el) => ({
      etiqueta: el.tagName.toLowerCase(),
      tipo: el.getAttribute("type") || el.getAttribute("role") || "",
      nombre: el.getAttribute("name") || "",
      id: el.id || "",
      ejemplo: el.getAttribute("placeholder") || "",
      rotulo: rotulo(el),
      // Las opciones de una lista fija sirven (uso, tipo de producto).
      opciones: el.tagName === "SELECT" ? [...el.options].slice(0, 30).map((o) => limpio(o.text)) : undefined,
    })),
    botones: visibles("button")
      .map((el) => limpio(el.textContent))
      // Un botón con números o CUIT puede traer datos de la persona.
      .filter((t) => t && t.length <= 30 && !/\d|cuit/i.test(t)),
  };
}

async function anotarPantalla(pagina) {
  const url = new URL(pagina.url());
  if (!DOMINIO.test(url.hostname)) return;
  const donde = direccion(pagina.url());
  const { campos, botones } = await pagina.evaluate(leerPantalla);
  informe.campos[donde] ??= {};
  for (const campo of campos) {
    const limpio = JSON.parse(JSON.stringify(campo), (_k, v) => (typeof v === "string" ? sinNumeros(v) : v));
    informe.campos[donde][`${limpio.rotulo}|${limpio.nombre}|${limpio.id}|${limpio.ejemplo}|${limpio.tipo}`] = limpio;
  }
  informe.botones[donde] = [...new Set([...(informe.botones[donde] ?? []), ...botones])];
  guardar();
}

/** Cuánto dura la sesión: solo nombres y vencimientos. */
async function anotarSesion(contexto, pagina) {
  const dias = (segundos) => Math.round(((segundos * 1000 - Date.now()) / 86_400_000) * 10) / 10;
  const cookies = (await contexto.cookies()).filter((c) => DOMINIO.test(c.domain.replace(/^\./, "")));
  informe.sesion.cookies = cookies.map((c) => ({
    nombre: sinNumeros(c.name),
    vence_en_dias: c.expires > 0 ? dias(c.expires) : "al cerrar el navegador",
  }));
  if (!DOMINIO.test(new URL(pagina.url()).hostname)) return;
  const almacen = await pagina.evaluate(() =>
    Object.keys(window.localStorage).map((clave) => {
      // Si el valor es un token con vencimiento, se toma solo la fecha.
      const partes = (window.localStorage.getItem(clave) || "").replace(/^"|"$/g, "").split(".");
      let vence = null;
      if (partes.length === 3) {
        try {
          vence = JSON.parse(atob(partes[1].replace(/-/g, "+").replace(/_/g, "/"))).exp ?? null;
        } catch {
          vence = null;
        }
      }
      return { clave, vence };
    }),
  );
  informe.sesion.almacenamiento = almacen.map((a) => ({
    nombre: sinNumeros(a.clave),
    vence_en_dias: a.vence ? dias(a.vence) : null,
  }));
  guardar();
}

async function main() {
  const contexto = await chromium.launchPersistentContext(PERFIL, {
    channel: process.env.PRUEBA_CANAL ?? "chrome",
    headless: process.env.PRUEBA_SIN_VENTANA === "1",
    viewport: null,
  });
  let cerrado = false;
  contexto.on("close", () => (cerrado = true));
  contexto.on("response", (r) => void anotarRespuesta(r).catch(() => {}));

  const pagina = contexto.pages()[0] ?? (await contexto.newPage());
  await pagina.goto(URL_INICIO, { waitUntil: "domcontentloaded" });
  await pagina.waitForTimeout(3000);
  informe.sesion_ya_iniciada_al_abrir = !(await pagina.locator("input[type=password]").count());
  guardar();

  console.log("\n1. Iniciá sesión en la ventana que se abrió (si la pide).");
  console.log("2. Hacé una simulación hasta ver las ofertas. NO cargues email ni celular.");
  console.log("3. Cerrá la ventana.\n");

  while (!cerrado && contexto.pages().length) {
    for (const p of contexto.pages()) {
      await anotarPantalla(p).catch(() => {});
      await anotarSesion(contexto, p).catch(() => {});
    }
    await new Promise((ok) => setTimeout(ok, 700));
  }
  await contexto.close().catch(() => {});
  guardar();
  console.log(`Listo. Mandame este archivo: ${SALIDA}`);
}

main().catch((error) => {
  console.error("No se pudo hacer la prueba:", error.message);
  process.exit(1);
});
