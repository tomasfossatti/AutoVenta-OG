/**
 * El consentimiento y el DNI de una precalificación — fork AutoVenta.
 *
 * Los lee el código en los mensajes de la conversación, nunca el modelo de IA:
 * la autorización para consultar los antecedentes de una persona tiene que ser
 * la que esa persona escribió, después de leer el texto fijo.
 *
 * Ante la duda se vuelve a preguntar. Un DNI leído de más consulta a otra persona.
 */

export const textoDeConsentimiento = (agencia: string): string =>
  `Para ver si la financiera te aprueba el crédito necesito tu autorización: ${agencia} va a consultar tus ` +
  "antecedentes crediticios con tu DNI, solo para esta operación.\n" +
  "Si estás de acuerdo, respondé ACEPTO y tu número de DNI.";

/** Lo que se le contesta después del texto de consentimiento. */
export const RESPUESTAS_FIJAS = {
  sin_respuesta: "Si querés que lo consultemos, respondé ACEPTO y tu número de DNI.",
  falta_aceptar: "Gracias. Para poder hacer la consulta me falta tu autorización: respondé ACEPTO.",
  falta_dni: "Gracias. Pasame tu número de DNI, con los ocho números, y la dejo pedida.",
  pedida: "Listo, quedó pedida la consulta a la financiera. La respuesta te llega por este mismo chat.",
  dni_dudoso: "Me aparecen dos números distintos. ¿Me pasás solo el DNI de quien va a sacar el crédito?",
} as const;

export interface MensajeLeido {
  id: string;
  direction: string;
  body: string | null;
  created_at: string;
}

export type Lectura =
  | { tipo: "sin_pedir" }
  | { tipo: "sin_respuesta" }
  | { tipo: "rechaza" }
  | { tipo: "falta_aceptar" }
  | { tipo: "falta_dni" }
  | { tipo: "dni_dudoso" }
  | { tipo: "completo"; consentimiento: MensajeLeido; dni: MensajeLeido };

const plano = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** ¿El mensaje le pide al cliente la autorización o el DNI? "Traé tu DNI a la visita" no. */
const PIDE_AUTORIZACION =
  /\bacepto\b|\bantecedentes\b|\b(?:necesito|pasame|pasas|mandame|mandas|enviame|decime|decis|escribime|confirmame|comparti\w*)\b[^.\n]{0,50}\b(?:dni|documento|autorizacion|autorices)\b/;
export const pideAutorizacion = (cuerpo: string): boolean => PIDE_AUTORIZACION.test(plano(cuerpo));

/**
 * ¿Lo pide con un texto fijo? Medido: el modelo lo reescribe, y una autorización
 * dada sobre otro texto no vale, así que el cliente aceptaba y se le volvía a pedir.
 */
export function llevaTextoFijo(cuerpo: string): boolean {
  const texto = plano(cuerpo);
  const consentimiento = textoDeConsentimiento("\n").split("\n").map(plano).filter(Boolean);
  return (
    consentimiento.every((parte) => texto.includes(parte)) ||
    Object.values(RESPUESTAS_FIJAS).some((r) => texto.includes(plano(r)))
  );
}

const RECHAZO =
  /\bno (?:lo |te |los )?(?:acepto|autorizo|quiero|doy|estoy de acuerdo|gracias)\b|\b(?:todavia|mejor|prefiero que|por ahora) no\b|^no(?:$|[.,!])/;
const DUDA = /\bno (?:se|estoy segur[oa])\b/;
const ACEPTA = /\b(?:acepto|autorizo|(?:estoy|toy) de acuerdo)\b/;
/** "Sí", "dale" y parecidos solo al empezar: en el medio de una frase dicen otra cosa. */
const ACEPTA_AL_EMPEZAR = /^(?:si|dale|ok|okey|listo|de acuerdo)(?:$|[.,!:;]|\s+(?:\d|mi|el|dni|dale|claro|por favor))/;

function decision(body: string): boolean | null {
  // "¿Qué pasa si acepto?" pregunta, no acepta.
  const texto = plano(body)
    .split(/(?<=[?])|(?=¿)|(?<=[!])\s|(?<=\.)\s/)
    .filter((frase) => !frase.trimEnd().endsWith("?"))
    .join(" ")
    .trim();
  if (RECHAZO.test(texto)) return false;
  if (DUDA.test(texto)) return null;
  return ACEPTA.test(texto) || ACEPTA_AL_EMPEZAR.test(texto) ? true : null;
}

const PESOS_DEL_CUIT = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
function cuitValido(digitos: string): boolean {
  const suma = PESOS_DEL_CUIT.reduce((s, p, i) => s + p * Number(digitos[i]), 0);
  return (11 - (suma % 11)) % 11 === Number(digitos[10]);
}

/**
 * Los DNI distintos que nombra un texto. Solo de ocho dígitos: los de siete son
 * de personas de más de 70 años, que la financiera no toma, y se confunden con
 * un teléfono.
 */
export function leerDnis(body: string): string[] {
  const texto = plano(body);
  const hallados = new Set<string>();
  const resto = texto.replace(/(?<!\d)(2[0-7])[- ]?(\d{2}\.?\d{3}\.?\d{3})[- ]?(\d)(?!\d)/g, (todo, tipo, dni, verificador) => {
    const digitos = `${tipo}${dni.replace(/\./g, "")}${verificador}`;
    if (cuitValido(digitos)) hallados.add(digitos.slice(2, 10));
    return " ".repeat(todo.length);
  });
  const conPalabra = /\b(?:dni|documento)\b/.test(texto);
  for (const m of resto.matchAll(/(?<![\d.,$+-])(\$\s*)?([1-9]\d(?:\d{6}|\.\d{3}\.\d{3}| \d{3} \d{3}))(?![.,-]?\d)(\s*(?:de )?pesos)?/g)) {
    const digitos = m[2]!.replace(/\D/g, "");
    // "$20.000.000", "20.000.000 pesos" y los números redondos son plata.
    if (m[1] || m[3] || (!conPalabra && digitos.endsWith("00000"))) continue;
    hallados.add(digitos);
  }
  return [...hallados];
}

/** `mensajes`: los de una conversación, del más viejo al más nuevo. */
export function leerConsentimiento(mensajes: readonly MensajeLeido[], texto: string): Lectura {
  // El texto puede haber salido partido en varios mensajes: vale cuando salió la última parte.
  const partes = texto.split("\n").map(plano);
  let pedido = -1;
  let dichas = new Set<string>();
  mensajes.forEach((m, i) => {
    if (m.direction !== "outbound") return;
    const cuerpo = plano(m.body ?? "");
    for (const p of partes) if (cuerpo.includes(p)) dichas.add(p);
    if (dichas.size === partes.length) {
      pedido = i;
      dichas = new Set();
    }
  });
  if (pedido < 0) return { tipo: "sin_pedir" };

  let acepta: MensajeLeido | null = null;
  let rechaza = false;
  let ultimo: { mensaje: MensajeLeido; dnis: string[] } | null = null;
  for (const m of mensajes.slice(pedido + 1)) {
    if (m.direction !== "inbound" || !m.body) continue;
    const d = decision(m.body);
    if (d !== null) {
      acepta = d ? m : null;
      rechaza = !d;
    }
    const dnis = leerDnis(m.body);
    if (dnis.length > 0) ultimo = { mensaje: m, dnis };
  }
  if (rechaza) return { tipo: "rechaza" };
  if (ultimo && ultimo.dnis.length > 1) return { tipo: "dni_dudoso" };
  if (acepta && ultimo) return { tipo: "completo", consentimiento: acepta, dni: ultimo.mensaje };
  if (acepta) return { tipo: "falta_dni" };
  return { tipo: ultimo ? "falta_aceptar" : "sin_respuesta" };
}
