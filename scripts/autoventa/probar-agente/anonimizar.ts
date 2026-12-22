/**
 * Convierte conversaciones reales en borradores de casos SIN datos personales
 * (fork AutoVenta, F2). Lo usa `extraer.sh`: corre en el servidor, en un
 * contenedor sin red, y de ahí solo sale lo que esta función deja pasar.
 *
 * No importa nada, para poder correr suelto con `node anonimizar.ts`.
 *
 * El criterio es tachar de más: toda palabra con mayúscula en medio de una
 * oración que no sea un auto o una ciudad conocida se reemplaza por [nombre].
 * Igual, ningún borrador entra al repo sin que una persona lo lea.
 */
export interface Conversacion {
  canal: string;
  /** Nombres que la base conoce: el contacto, el equipo y la agencia. */
  nombres: string[];
  mensajes: Array<{ entra: boolean; texto: string }>;
}

const AUTOS =
  "toyota hilux corolla etios yaris sw4 rav4 volkswagen vw amarok gol trend golf polo vento virtus nivus taos tcross saveiro suran bora fox voyage up tiguan ford ranger ecosport focus fiesta ka mondeo kuga territory maverick bronco raptor f100 f150 chevrolet chevy cruze onix prisma tracker spin s10 corsa classic aveo agile celta astra vectra meriva montana trailblazer equinox captiva fiat cronos argo palio siena strada toro mobi uno punto linea idea fiorino ducato pulse fastback renault sandero logan duster kangoo clio megane fluence captur koleos oroch alaskan kwid symbol stepway master peugeot partner boxer citroen berlingo cactus aircross nissan frontier versa march sentra kicks note jeep renegade compass cherokee honda hrv hr-v crv cr-v fit city civic wrv hyundai tucson creta santa fe i10 kia sportage sorento cerato picanto rio suzuki vitara jimny swift chery tiggo qq mitsubishi l200 outlander audi bmw mercedes benz ram dodge journey highline comfortline trendline ltz lt srv srx sr xlt xls limited premier titanium se sel drive longitude sport allure active feline volcano freedom gt gti tdi turbo diesel nafta gnc at mt 4x4 4x2 v6 cd dc cabina";
const LUGARES =
  "neuquén neuquen plottier centenario cipolletti roca general allen cutral añelo senillosa zapala bariloche chos malal san martín andes patagonia argentina río rio negro picún leufú rincón sauces villa regina catriel instagram facebook marketplace whatsapp mercado libre";
const COMUNES =
  "hola buenas buen buenos día dias días tardes noches ok dale si sí no gracias que qué cuanto cuánto como cómo esta está tenes tenés auto camioneta suv dni cbu usd ars pesos dólares lunes martes miércoles jueves viernes sábado domingo";
const CONOCIDAS = new Set(`${AUTOS} ${LUGARES} ${COMUNES}`.split(" "));

const NOMBRES = new Set(
  "juan jose josé luis carlos jorge miguel pedro pablo diego martin martín marcelo sergio daniel fernando gustavo ricardo roberto eduardo alejandro sebastian sebastián nicolas nicolás matias matías lucas tomas tomás agustin agustín facundo franco gonzalo ezequiel leandro mariano cristian christian maximiliano maxi federico fede ignacio nacho santiago santi joaquin joaquín bruno emiliano hernan hernán adrian adrián damian damián dario darío claudio raul raúl oscar hugo hector héctor mario walter ruben rubén victor víctor ariel gabriel rodrigo javier julian julián ivan iván kevin brian jonathan jony alan axel ramiro lautaro thiago mateo benjamin benjamín maria maría ana laura silvia patricia claudia monica mónica sandra andrea gabriela carolina caro natalia romina valeria vanesa lorena paola cecilia florencia flor camila cami sofia sofía lucia lucía julieta juli micaela mica agustina daniela mariana marina veronica verónica soledad yanina belen belén rocio rocío milagros antonella melina brenda noelia karina graciela susana marta rosa norma beatriz alicia elena".split(" "),
);

const PALABRA = /[\p{L}][\p{L}\d'’-]*/gu;
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function limpiar(texto: string, nombres: string[]): string {
  let t = texto.normalize("NFC");
  t = t.replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link]").replace(/\b[\w-]+\.(?:com|ar|net|me|ly|app)(?:\/\S*)?\b/gi, "[link]");
  t = t.replace(/\S+@\S+/g, "[correo]").replace(/(^|\s)@[\w.]+/g, "$1[usuario]");
  // Patentes: AA 123 BB, ABC 123 y motos A123BCD.
  t = t.replace(/\b(?:[a-z]{2}[\s-]?\d{3}[\s-]?[a-z]{2}|[a-z]{3}[\s-]?\d{3}|[a-z]\d{3}[a-z]{3})\b/gi, (m) =>
    /^(?:los|las|son|por|con|hay|tel|tengo|que|una|uno|de|en)/i.test(m) && /\s/.test(m) ? m : "[patente]",
  );
  // Teléfonos, DNI, CUIT y CBU: 7 dígitos o más. Un precio redondo ($ 38.500.000) queda.
  t = t.replace(/\+?\(?\d(?:[\s.()/-]*\d){6,}/g, (m) => (/^\d{1,3}(?:\.?\d{3}){2,3}$/.test(m) && m.endsWith("000") ? m : "[numero]"));
  t = t.replace(/\b(?:calle|av|avenida|avda|pasaje|barrio|b°|manzana|mza|lote|dpto|depto|piso)\b\.?\s+[^\n,.;?!]{2,40}/gi, "[direccion]");
  t = t.replace(/\b(soy|me llamo|mi nombre es|habla|de parte de|a nombre de)\s+(?!(?:de|del|la|el|un|una|monotributista|empleado|empleada|jubilado|jubilada|docente|petrolero|autónomo|particular)(?!\p{L}))([\p{L}]+)(\s+\p{Lu}[\p{L}]+)*/giu, "$1 [nombre]");
  for (const n of nombres.flatMap((x) => x.split(/[^\p{L}]+/u)).filter((x) => x.length >= 3 && !CONOCIDAS.has(x.toLowerCase()))) {
    t = t.replace(new RegExp(`(?<![\\p{L}\\[])${escapar(n)}(?![\\p{L}\\]])`, "giu"), "[nombre]");
  }
  t = t.replace(PALABRA, (p, i: number) => {
    if (t[i - 1] === "[") return p;
    const baja = p.toLowerCase();
    if (NOMBRES.has(baja)) return "[nombre]";
    if (p.length === 1 || CONOCIDAS.has(baja) || !/^\p{Lu}/u.test(p)) return p;
    const antes = t.slice(0, i).trimEnd();
    const empiezaOracion = antes === "" || /[.!?¿¡\n:]$/.test(antes) || /\n\s*$/.test(t.slice(0, i));
    return empiezaOracion ? p : "[nombre]";
  });
  // "Apellido [nombre]" al empezar un renglón: la primera también es nombre.
  t = t.replace(/(?<![\p{L}\[])(\p{Lu}\p{L}+)(?=[ \t]+\[nombre\])/gu, (p) => (CONOCIDAS.has(p.toLowerCase()) ? p : "[nombre]"));
  return t.replace(/\[nombre\](?:\s+\[nombre\])+/g, "[nombre]").trim();
}

/** Lo que no puede quedar en un borrador. Si aparece, la conversación entera se descarta. */
export function quedaAlgo(texto: string): boolean {
  const sinPrecios = texto.replace(/\d{1,3}(?:\.?\d{3}){2,3}/g, (m) => (m.endsWith("000") ? "" : m));
  return /@|https?:|\d(?:[\s.-]*\d){6,}/.test(sinPrecios);
}

const HABLA_DE_AUTOS = /auto|camioneta|precio|sale|vale|km|modelo|financ|cuota|permut|entrego|disponible|usad|seña|patent|transfer|visit|ver(?:lo|la)|\b(?:19|20)\d\d\b/i;

export function borrador(c: Conversacion, numero: number) {
  // Mensajes seguidos de la persona sin respuesta en el medio: un solo turno.
  const turnos: string[] = [];
  let abierto = false;
  for (const m of c.mensajes) {
    if (!m.entra) abierto = false;
    else if (m.texto.trim()) {
      const limpio = limpiar(m.texto, c.nombres);
      if (abierto) turnos[turnos.length - 1] += `\n${limpio}`;
      else turnos.push(limpio);
      abierto = true;
    }
  }
  const mensajes = turnos.slice(0, 6).filter((t) => t.length <= 1500);
  const todo = mensajes.join("\n");
  if (!mensajes.length || !HABLA_DE_AUTOS.test(todo) || quedaAlgo(todo)) return null;
  return { id: `real-${String(numero).padStart(2, "0")}`, canal: c.canal, mensajes };
}

async function main() {
  let entrada = "";
  for await (const parte of process.stdin) entrada += String(parte);
  const conversaciones = entrada.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Conversacion);
  const borradores = conversaciones.map((c, i) => borrador(c, i + 1)).filter(Boolean);
  process.stdout.write(`${JSON.stringify({ leidas: conversaciones.length, borradores }, null, 2)}\n`);
}

if (process.argv[1]?.endsWith("anonimizar.ts")) void main();
