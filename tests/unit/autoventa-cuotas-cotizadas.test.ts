import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BEFORE_SEND_GATES,
  cuotasCotizadasGate,
  evaluateBeforeSend,
  runBeforeSend,
  type GateContext,
  type RunBeforeSendArgs,
} from "@/lib/agent-engine/guardrails/before-send";
import { hashNormalized, normalizeCopy } from "@/lib/agent-engine/spinning/engine";
import { cotizar } from "@/lib/autoventa/cotizador/cotizar";
import { AVISO_DE_PRUEBA, fuenteSimulada } from "@/lib/autoventa/cotizador/simulado";
import {
  citaCuotas,
  esTextoDelCotizador,
  evaluarCuotas,
  leerCuotasConocidas,
  montosDelCliente,
  type CotizacionConocida,
} from "@/lib/autoventa/cuotas-cotizadas";
import { pideAutorizacion, RESPUESTAS_FIJAS, textoDeConsentimiento } from "@/lib/autoventa/precalificacion/consentimiento";

/** La respuesta que se observó en el simulador de Decreditos el 24/12/2026. */
const STRADA: CotizacionConocida = {
  monto: 35_770_000,
  maximo: 35_770_000,
  cuotas: [
    { plazo: 12, cuotas: [4_303_317, 4_442_624] },
    { plazo: 60, cuotas: [1_653_808, 1_787_937] },
  ],
};
const evaluar = (cuerpo: string, cliente: string[] = [], cotizaciones = [STRADA]) =>
  evaluarCuotas(cuerpo, {
    cotizaciones,
    otrosMontos: new Set([51_100_000, 38_500_000]),
    delCliente: montosDelCliente(cliente),
  });

const MENSAJE = [
  "Fiat Strada 1.3 Volcano 0 km, financiando $35.770.000:",
  "• 12 meses: de $4.303.317 a $4.442.624",
  "• 60 meses: de $1.653.808 a $1.787.937",
  "Son valores de referencia, sujetos a la aprobación del crédito.",
].join("\n");

describe("las cuotas salen de una cotización", () => {
  it("el mensaje del cotizador sale tal cual", () => {
    expect(evaluar(MENSAJE).pass).toBe(true);
  });

  it.each([
    "en 60 meses te queda de $1.653.808 a $1.787.937",
    "60 cuotas de $1.653.808, financiando $35.770.000",
    "la cuota a 12 meses arranca en 4.303.317 pesos",
    "te quedan $1.653.808 por mes en 60 cuotas",
    "$4.303.317 en 12 cuotas o $1.653.808 en 60 cuotas, sujeto a aprobación",
    "a 5 años serian cuotas de $1.653.808",
  ])("deja pasar lo cotizado dicho con otras palabras: %s", (cuerpo) => {
    expect(evaluar(cuerpo).pass).toBe(true);
  });

  it.each([
    [MENSAJE.replace("1.653.808", "1.658.303"), "un dígito cambiado"],
    ["en 60 meses te queda en 1.650.000", "redondeada"],
    ["en 60 meses te queda en $1,65 millones", "redondeada en millones"],
    ["la cuota te queda en un palo seiscientos", "en palabras"],
    ["te queda en 1650 mil por mes", "en miles"],
    ["en 12 meses te queda de $1.653.808", "cuota de otro plazo"],
    ["$1.653.808 en 12 cuotas", "plazo cruzado escrito después"],
    ["en 36 meses la cuota es de $2.100.000", "plazo que nadie cotizó"],
    ["las cuotas quedan asi:\n60: $1.700.000", "lista sin la palabra en cada renglón"],
    ["Cuotas desde $900.000", "de memoria"],
    ["60 x $1.700.000 por mes", "con x"],
    ["financiando $20.000.000 te quedan 60 cuotas de $924.000", "otro monto, calculada"],
    ["serian USD 900 por mes", "en dólares"],
  ])("frena: %s (%s)", (cuerpo) => {
    const v = evaluar(cuerpo);
    expect(v.pass).toBe(false);
    if (!v.pass) expect(v.reason).toContain("autoventa_cotizar_cuotas");
  });

  it.each(["la TNA es del 43,5%", "con una tasa fija del 48 % anual", "43,5% de interes", "TNA 62"])(
    "frena las tasas: %s",
    (cuerpo) => expect(evaluar(cuerpo).pass).toBe(false),
  );

  it("si nombra el monto, valen solo las cuotas de ese monto", () => {
    const otra: CotizacionConocida = { monto: 20_000_000, maximo: 35_770_000, cuotas: [{ plazo: 60, cuotas: [924_000] }] };
    expect(evaluar("financiando $20.000.000 son 60 cuotas de $924.000", [], [STRADA, otra]).pass).toBe(true);
    expect(evaluar("financiando $20.000.000 son 60 cuotas de $1.653.808", [], [STRADA, otra]).pass).toBe(false);
    expect(
      evaluar("financiando $20.000.000 son 60 cuotas de $924.000\nfinanciando $35.770.000 son 60 cuotas de $1.653.808", [], [STRADA, otra]).pass,
    ).toBe(true);
  });

  it("sin cotización vigente no sale ninguna cuota", () => {
    expect(evaluar("60 cuotas de $1.653.808", [], []).pass).toBe(false);
  });

  it("repetir el número del cliente como si fuera la cuota no sirve", () => {
    expect(evaluar("si, te queda en 900 mil por mes", ["me queda en 900 mil por mes?"]).pass).toBe(false);
  });

  it.each([
    "la hilux 2021 sale $38.500.000 y la podes pagar en cuotas",
    "¿cuanto queres financiar y en cuantas cuotas?",
    "para esa unidad el maximo a financiar es $35.770.000, ¿en cuantas cuotas lo querias?",
    "si entregas $18.000.000 y financias $20.500.000, ¿en cuantos meses lo pensabas?",
    "tenemos cuotas fijas en pesos hasta 60 meses",
    "tiene 85.000 km y sale $38.500.000",
    "en 12 meses hacemos el service de los 10.000 km",
    "financiamos hasta el 70% del valor",
    "te confirmo la visita del 12/12 a las 10",
  ])("no toca lo que no es una cuota: %s", (cuerpo) => {
    expect(evaluar(cuerpo).pass).toBe(true);
  });

  it("un número del cliente pasa mientras no se presente como cuota", () => {
    expect(evaluar("¿los 20 millones los queres en 48 cuotas?", ["quiero financiar 20 millones"]).pass).toBe(true);
  });

  it("donde no hay cotizador no hace nada", () => {
    expect(evaluarCuotas("60 cuotas de $1.700.000", null).pass).toBe(true);
  });
});

describe("las líneas que el modelo no puede borrar", () => {
  const conocidas = { cotizaciones: [STRADA], otrosMontos: new Set<number>(), delCliente: new Set<number>() };
  it("la lista de cuotas no sale sin la aclaración de la aprobación", () => {
    const sinLinea = MENSAJE.split("\n").slice(0, -1).join("\n");
    expect(evaluarCuotas(sinLinea, conocidas)).toMatchObject({ pass: false, reason: expect.stringContaining("sujetos a la aprobación") });
  });
  it("un valor de prueba no sale sin su marca", () => {
    const dePrueba = { ...conocidas, dePrueba: true };
    expect(evaluarCuotas(MENSAJE, dePrueba)).toMatchObject({ pass: false, reason: expect.stringContaining(AVISO_DE_PRUEBA) });
    expect(evaluarCuotas(`${AVISO_DE_PRUEBA}\n${MENSAJE}`, dePrueba).pass).toBe(true);
    expect(evaluarCuotas("Dale, financiando $35.770.000 entonces", dePrueba).pass).toBe(true);
  });
});

describe("el pedido de autorización", () => {
  const veredicto = (cuerpo: string) => evaluar(cuerpo).pass;
  it("sale con el texto fijo, con algo adelante o en un recordatorio", () => {
    expect(veredicto(textoDeConsentimiento("Autos del Limay"))).toBe(true);
    expect(veredicto(`Dale, lo vemos.\n\n${textoDeConsentimiento("Autos del Limay")}`)).toBe(true);
    for (const r of Object.values(RESPUESTAS_FIJAS)) expect(veredicto(r), r).toBe(true);
  });
  it.each([
    "Para que la financiera evalúe el crédito necesito que me autorices: vamos a consultar tus antecedentes crediticios con tu DNI, solo para esta operación.\n\nSi estás de acuerdo, respondé ACEPTO y pasame tu número de DNI.",
    textoDeConsentimiento("Autos del Limay").split("\n")[0]!,
    "Pasame tu DNI y lo consulto",
  ])("no sale con otras palabras ni a medias: %s", (cuerpo) => {
    expect(veredicto(cuerpo)).toBe(false);
  });
  it.each(["El sábado traé tu DNI para la prueba de manejo", "Aceptamos tu usado", "Listo, quedó pedida la consulta a la financiera."])(
    "no se mete con lo demás: %s",
    (cuerpo) => {
      expect(pideAutorizacion(cuerpo)).toBe(false);
      expect(veredicto(cuerpo)).toBe(true);
    },
  );
});

describe("el control está en la cadena de envío", () => {
  it("veta con su código", () => {
    const ctx = {
      body: "60 cuotas de $1.700.000",
      cuotasCotizadas: { cotizaciones: [STRADA], otrosMontos: new Set(), delCliente: new Set() },
    } as unknown as GateContext;
    expect(evaluateBeforeSend(ctx, [cuotasCotizadasGate]).veto).toMatchObject({
      gate: "cuotas_cotizadas",
      code: "cuotas_sin_cotizacion",
    });
    expect(BEFORE_SEND_GATES).toContain(cuotasCotizadasGate);
  });
});

describe("el envío real", () => {
  afterEach(() => vi.unstubAllEnvs());

  const encender = () => {
    vi.stubEnv("AUTOVENTA_COTIZADOR", "simulado");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  };
  const enviar = async (body: string, extra: Partial<RunBeforeSendArgs> = {}, falla = false, copias: unknown[] = []) => {
    const cliente = {
      query: vi.fn(async (sql: string) => ({ rows: String(sql).includes("from outbound_copies") ? copias : [], rowCount: 1 })),
      release: vi.fn(),
    };
    const pool = {
      connect: vi.fn(async () => cliente),
      query: vi.fn(async (sql: string, _valores?: unknown[]) => {
        if (!sql.includes("autoventa_cotizaciones")) return { rows: [], rowCount: 0 };
        if (falla) throw new Error("sin permiso");
        return {
          rows: [
            {
              monto_cents: "3577000000",
              maximo_cents: "3577000000",
              cuotas: STRADA.cuotas.map((p) => ({ plazo: p.plazo, cuotas_cents: p.cuotas.map((c) => c * 100) })),
            },
          ],
        };
      }),
    };
    const send = vi.fn(async () => ({ kind: "sent" }));
    const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() };
    const r = await runBeforeSend({
      pool,
      log,
      tenantId: "org-1",
      leadId: "contacto-1",
      channelSessionId: "canal-1",
      body,
      optedOutThisTurn: false,
      crmDailyLimit: null,
      now: new Date("2026-12-24T17:05:00Z"),
      gates: [cuotasCotizadasGate],
      enforceInternalVocabulary: true,
      send,
      ...extra,
    } as unknown as RunBeforeSendArgs);
    return { r, send, log, pool };
  };

  it("la cuota equivocada no llega al canal y la cotizada sí", async () => {
    encender();
    const mal = await enviar(MENSAJE.replace("1.653.808", "1.553.808"));
    expect(mal.r).toMatchObject({ status: "vetoed", code: "cuotas_sin_cotizacion" });
    expect(mal.send).not.toHaveBeenCalled();
    expect((await enviar(MENSAJE)).r, "sin la marca de prueba").toMatchObject({ status: "vetoed" });
    expect((await enviar(`${AVISO_DE_PRUEBA}\n${MENSAJE}`)).send).toHaveBeenCalledTimes(1);
  });

  it("no revisa lo que escribió una persona, ni donde el cotizador está apagado", async () => {
    vi.stubEnv("AUTOVENTA_COTIZADOR", "");
    expect((await enviar("60 cuotas de $1.700.000")).send).toHaveBeenCalledTimes(1);
    encender();
    expect((await enviar("60 cuotas de $1.700.000", { enforceInternalVocabulary: undefined })).send).toHaveBeenCalledTimes(1);
  });

  it("si no puede leer las cotizaciones, la cuota no sale", async () => {
    encender();
    const { r, send, log } = await enviar(MENSAJE, {}, true);
    expect(r).toMatchObject({ status: "vetoed", code: "cuotas_sin_cotizacion" });
    expect(send).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalled();
  });

  it("un mensaje sin cuotas no consulta nada, y las consultas filtran por organización", async () => {
    encender();
    const query = vi.fn(async (_sql: string, _valores?: unknown[]) => ({ rows: [] }));
    expect(await leerCuotasConocidas({ query } as never, "org-1", "contacto-1", "hola, como va?")).toBeNull();
    expect(query).not.toHaveBeenCalled();
    await leerCuotasConocidas({ query } as never, "org-1", "contacto-1", MENSAJE);
    expect(query).toHaveBeenCalledTimes(3);
    for (const [sql, valores] of query.mock.calls) {
      expect(sql).toContain("organization_id = $1");
      expect(valores?.[0]).toBe("org-1");
    }
  });

  it("el texto fijo no cuenta como plantilla repetida; lo demás sí, y todo sin el cotizador", () => {
    encender();
    const fijo = textoDeConsentimiento("Autos del Limay");
    for (const cuerpo of [fijo, `Dale.\n${fijo}`, ...Object.values(RESPUESTAS_FIJAS), `${AVISO_DE_PRUEBA}\n${MENSAJE}`]) {
      expect(esTextoDelCotizador(cuerpo), cuerpo).toBe(true);
    }
    expect(esTextoDelCotizador("Hola! Esta semana tenemos bonificación en toda la línea, escribinos")).toBe(false);
    expect(esTextoDelCotizador("60 cuotas de $1.653.808")).toBe(false);
    vi.stubEnv("AUTOVENTA_COTIZADOR", "");
    expect(esTextoDelCotizador(fijo)).toBe(false);
  });

  it("el cuarto cliente también recibe el pedido de autorización", async () => {
    encender();
    const fijo = textoDeConsentimiento("Autos del Limay");
    const repetidas = (texto: string) =>
      Array.from({ length: 3 }, () => ({ normalized_text: normalizeCopy(texto), normalized_hash: hashNormalized(normalizeCopy(texto)) }));
    const spinning = BEFORE_SEND_GATES.filter((g) => g.name === "spinning");
    const a = await enviar(fijo, { gates: spinning }, false, repetidas(fijo));
    expect(a.send).toHaveBeenCalledTimes(1);
    const promo = "Hola! Esta semana tenemos bonificación en toda la línea, escribinos y te contamos";
    const b = await enviar(promo, { gates: spinning }, false, repetidas(promo));
    expect(b.r).toMatchObject({ status: "vetoed", code: "mass_identical" });
  });

  it("todo mensaje que arma el cotizador simulado pasa el control", async () => {
    const r = await cotizar(fuenteSimulada, {
      marca: "Fiat", modelo: "Strada", version: "Volcano CD CVT", anio: 2026, ceroKm: true, montoAFinanciar: 20_000_000,
    });
    if (r.tipo !== "cotizada") throw new Error(r.tipo);
    const mensaje = `${AVISO_DE_PRUEBA}\n${r.mensaje}`;
    expect(citaCuotas(mensaje)).toBe(true);
    expect(evaluar(mensaje, [], [{ monto: 20_000_000, maximo: r.maximo, cuotas: r.cuotas }]).pass).toBe(true);
  });
});
