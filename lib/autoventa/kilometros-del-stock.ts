/**
 * LOS KILÓMETROS SALEN DE LA FICHA (fork AutoVenta).
 *
 * Medido en producción el 22/12/2026: la ficha de una Amarok decía 109.000 km,
 * el agente consultó el stock en ese mismo turno y le escribió 89.000 al
 * cliente. El modelo redacta el mensaje con sus palabras, y al copiar un número
 * puede cambiar un dígito. Una instrucción en el prompt baja la frecuencia, no
 * la lleva a cero, así que la comparación se hace acá, en código, antes de
 * enviar.
 *
 * Qué compara: cada kilometraje que el mensaje AFIRMA contra las unidades
 * activas del stock. Si nombra un modelo, el número tiene que ser de una unidad
 * de ese modelo (y del año escrito al lado, cuando lo hay). Si no nombra
 * ninguno, alcanza con que sea de alguna unidad.
 *
 * Qué deja pasar a propósito:
 *   - los km que dijo el cliente, que suelen ser los del usado que entrega;
 *   - los límites ("hasta 300.000 km", "menos de 50 mil km") y la garantía o el
 *     service ("cada 10.000 km"), que no describen una unidad;
 *   - números menores a 1.000 km, que son distancias;
 *   - organizaciones sin fichas de vehículos, donde no hay contra qué comparar.
 *
 * La regla es pura. La lectura de la base está al final y la usan el envío real
 * (`guardrails/before-send.ts`) y la prueba del agente (`agent/preview.ts`).
 */
import type { Queryable } from "@/lib/agent-engine/queue/queue";

export interface UnidadDelStock {
  nombre: string;
  modelo: string | null;
  anio: number | null;
  /** Los de la ficha y los que figuren en el nombre o la descripción. */
  kilometros: readonly number[];
}

export interface KilometrosConocidos {
  unidades: readonly UnidadDelStock[];
  /** Todo número que el cliente escribió o dictó, leído también como miles. */
  delCliente: ReadonlySet<number>;
}

export type VereditoDeKilometros = { pass: true } | { pass: false; reason: string };

const MINIMO_KM = 1_000;

const NUMERO = String.raw`\d{1,3}(?:[.,]\d{3})+|\d{1,3}(?:[.,]\d)?\s*mil|\d{4,7}`;
const UNIDAD = String.raw`(?:kms?|kilometros|quilometros)\b`;
/** "109.000 km", "109 mil km", "109000 kilómetros". */
const NUMERO_KM = new RegExp(String.raw`(?<![\d.,])(${NUMERO})\s*(?:de\s+)?${UNIDAD}`, "g");
/** "kilometraje: 109.000", "km 109.000". Sin número pegado antes, para no leer "109.000 km 2.019". */
const KM_NUMERO = new RegExp(
  String.raw`(?<!\d\s{0,2})\b(?:kms?|kilometros|kilometraje)\s*(?::|es de|son|de)?\s*(\d{1,3}(?:[.,]\d{3})+|\d{1,3}\s*mil)(?![\d.,]*\d)`,
  "g",
);
const LIMITE_ANTES =
  /(?:hasta|menos de|mas de|maximo|minimo|tope|limite|supera[nr]?|pasa[nr]?|menor(?:es)? a|mayor(?:es)? a|debajo de|arriba de|encima de|cada|entre)(?:\s+(?:de|los|las|unos))*\s*$/;
const LIMITE_DESPUES = /^\s*(?:o menos|o mas|como maximo|de garantia)/;
const GARANTIA_O_SERVICE = /\b(?:garantia|service)\b[^\n]{0,40}$/;
const ANIO = /(?<![\d.,$])(?:19[5-9]\d|20\d{2})(?![\d.,]*\d)/g;
/** Primera palabra que no identifica al modelo por sí sola. */
const PALABRA_GENERICA = new Set(["nuevo", "nueva", "new", "grand", "gran", "serie", "clase"]);

/** Minúsculas y sin acentos, con el MISMO largo: las posiciones valen en los dos textos. */
function normalizar(texto: string): string {
  return [...texto]
    .map((c) => {
      const base = c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
      return base.length === c.length ? base : c;
    })
    .join("");
}

function aNumero(texto: string): number {
  const mil = /^(\d{1,3})(?:[.,](\d))?\s*mil$/.exec(texto.trim());
  if (mil) return Number(mil[1]) * 1_000 + Number(mil[2] ?? 0) * 100;
  return Number(texto.replace(/[^\d]/g, ""));
}

interface Mencion {
  km: number;
  pos: number;
  fin: number;
}

function menciones(texto: string): Mencion[] {
  const porPosicion = new Map<number, Mencion>();
  for (const patron of [NUMERO_KM, KM_NUMERO])
    for (const m of texto.matchAll(patron)) {
      const numero = m[1]!;
      const pos = m.index + m[0].indexOf(numero);
      const km = aNumero(numero);
      if (km >= MINIMO_KM) porPosicion.set(pos, { km, pos, fin: m.index + m[0].length });
    }
  return [...porPosicion.values()].sort((a, b) => a.pos - b.pos);
}

/** Los km que el mensaje afirma de un auto, ya sin límites, garantías ni distancias. */
function afirmados(texto: string): Mencion[] {
  return menciones(texto).filter((m) => {
    const antes = texto.slice(Math.max(0, m.pos - 60), m.pos).split("\n").at(-1) ?? "";
    return (
      !LIMITE_ANTES.test(antes) &&
      !GARANTIA_O_SERVICE.test(antes) &&
      !LIMITE_DESPUES.test(texto.slice(m.fin, m.fin + 20))
    );
  });
}

export function citaKilometros(texto: string): boolean {
  return afirmados(normalizar(texto)).length > 0;
}

/** Los km escritos en un texto libre del stock (nombre y descripción). */
export function kilometrosEnTexto(texto: string): number[] {
  return afirmados(normalizar(texto)).map((m) => m.km);
}

/**
 * Lo que dijo el cliente se lee con holgura: a "¿cuántos km tiene?" contesta
 * "163", "163 mil" o "163.000".
 */
export function numerosDelCliente(textos: readonly string[]): Set<number> {
  const salida = new Set<number>();
  for (const texto of textos)
    for (const m of normalizar(texto).matchAll(
      new RegExp(String.raw`(?<![\d.,])(${NUMERO}|\d{2,3})(?![\d]|[.,]\d)`, "g"),
    )) {
      const n = aNumero(m[1]!);
      salida.add(n < 1_000 ? n * 1_000 : n);
    }
  return salida;
}

const escapar = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Dónde nombra el texto a cada modelo del stock: completo o por su primera palabra. */
function modelosNombrados(texto: string, unidades: readonly UnidadDelStock[]) {
  const salida: { pos: number; unidad: UnidadDelStock }[] = [];
  for (const unidad of unidades) {
    const modelo = normalizar(unidad.modelo ?? "").trim();
    if (modelo === "") continue;
    const primera = modelo.split(/\s+/)[0]!;
    const formas =
      (primera.length >= 3 || /\d/.test(primera)) && !PALABRA_GENERICA.has(primera)
        ? [modelo, primera]
        : [modelo];
    const patron = new RegExp(
      String.raw`(?<![\p{L}\d.,$])(?:${formas.map(escapar).join("|")})(?![\p{L}\d]|[.,]\d)`,
      "gu",
    );
    for (const m of texto.matchAll(patron)) salida.push({ pos: m.index, unidad });
  }
  return salida.sort((a, b) => a.pos - b.pos);
}

const formatear = (km: number): string => km.toLocaleString("es-AR");

function describir(u: UnidadDelStock): string {
  const anio = u.anio !== null && !u.nombre.includes(String(u.anio)) ? ` ${u.anio}` : "";
  return u.kilometros.length > 0
    ? `${u.nombre}${anio}: ${u.kilometros.map(formatear).join(" o ")} km`
    : `${u.nombre}${anio}: la ficha no trae kilómetros`;
}

export function evaluarKilometros(
  cuerpo: string,
  conocidos: KilometrosConocidos | null | undefined,
): VereditoDeKilometros {
  if (!conocidos || conocidos.unidades.length === 0) return { pass: true };
  const texto = normalizar(cuerpo);
  const citados = afirmados(texto).filter((m) => !conocidos.delCliente.has(m.km));
  if (citados.length === 0) return { pass: true };

  const nombrados = modelosNombrados(texto, conocidos.unidades);
  const malos: string[] = [];
  const correctas = new Set<UnidadDelStock>();

  for (const m of citados) {
    const finDeLinea = texto.indexOf("\n", m.fin) === -1 ? texto.length : texto.indexOf("\n", m.fin);
    const ultimaPos = nombrados.filter((n) => n.pos < m.pos).at(-1)?.pos;
    const siguientePos = nombrados.find((n) => n.pos >= m.fin && n.pos < finDeLinea)?.pos;
    const enPosicion = (pos: number | undefined) =>
      pos === undefined ? [] : nombrados.filter((n) => n.pos === pos).map((n) => n.unidad);

    const anteriores = enPosicion(ultimaPos);
    const siguientes = enPosicion(siguientePos);
    const sinModelo = anteriores.length === 0 && siguientes.length === 0;
    // ponytail: sin modelo en el mensaje ("tiene 127.000 km") se acepta el de
    // cualquier unidad. Cruzarlo con el auto del que viene la charla pide leer
    // el historial; se agrega si aparece un caso real.
    const tieneEseKm = (u: UnidadDelStock) => u.kilometros.includes(m.km);
    const candidatas = sinModelo ? conocidos.unidades : [...anteriores, ...siguientes];

    // El año solo cuenta si está en la misma línea, entre el modelo y los km, y
    // sin una negación en el medio ("la 2022 no la tengo, esta tiene…").
    const inicioDeLinea = texto.lastIndexOf("\n", m.pos - 1) + 1;
    const desde = Math.max(inicioDeLinea, ultimaPos ?? 0);
    const anio = [...texto.slice(desde, m.pos).matchAll(ANIO)].at(-1);
    const trasElAnio = anio ? texto.slice(desde + anio.index, m.pos) : "";
    const anioEscrito =
      anio && anteriores.length > 0 && !/\b(?:no|pero)\b/.test(trasElAnio) ? Number(anio[0]) : null;
    const delAnio = (u: UnidadDelStock) => anioEscrito === null || u.anio === null || u.anio === anioEscrito;

    const bien = siguientes.some(tieneEseKm) || candidatas.some((u) => tieneEseKm(u) && delAnio(u));
    if (bien) continue;
    malos.push(
      `${formatear(m.km)} km${anioEscrito !== null && candidatas.some(tieneEseKm) ? ` con año ${anioEscrito}` : ""}`,
    );
    for (const u of candidatas) correctas.add(u);
  }

  if (malos.length === 0) return { pass: true };
  return {
    pass: false,
    reason:
      `Estos kilómetros no coinciden con la ficha del stock: ${[...new Set(malos)].join(", ")}. ` +
      `Lo que dice la ficha: ${[...correctas].slice(0, 10).map(describir).join("; ")}. ` +
      "Volvé a enviar el mensaje completo con el número exacto de la ficha de ese auto. " +
      "Si no estás seguro de cuál es, sacá los kilómetros del mensaje.",
  };
}

/** Las unidades activas de la organización, con los km de la ficha y de la descripción. */
export async function leerUnidadesDelStock(db: Queryable, organizationId: string): Promise<UnidadDelStock[]> {
  const { rows } = await db.query<{
    nome: string;
    descricao: string | null;
    modelo: string | null;
    anio: number | null;
    kilometros: number | null;
  }>(
    `select p.nome, p.descricao, v.modelo, v.anio, v.kilometros
       from catalog_vehicle_details v
       join catalog_products p on p.id = v.product_id and p.organization_id = v.organization_id
      where v.organization_id = $1 and p.ativo`,
    [organizationId],
  );
  return rows.map((r) => ({
    nombre: r.nome,
    modelo: r.modelo,
    anio: r.anio,
    kilometros: [
      ...new Set([
        ...(r.kilometros === null ? [] : [r.kilometros]),
        ...kilometrosEnTexto(`${r.nome}\n${r.descricao ?? ""}`),
      ]),
    ],
  }));
}

/**
 * Todo lo que hace falta para juzgar UN mensaje. `null` cuando el mensaje no
 * cita kilómetros (el envío común no paga la consulta) o cuando no hay stock.
 */
export async function leerKilometrosConocidos(
  db: Queryable,
  organizationId: string,
  contactId: string,
  cuerpo: string,
): Promise<KilometrosConocidos | null> {
  if (!citaKilometros(cuerpo)) return null;
  const unidades = await leerUnidadesDelStock(db, organizationId);
  if (unidades.length === 0) return null;
  const { rows } = await db.query<{ texto: string | null }>(
    `(select concat_ws(' ', m.body, m.media_derived_text) as texto
        from messages m
       where m.organization_id = $1 and m.contact_id = $2 and m.direction = 'inbound'
       order by m.sent_at desc
       limit 200)
      union all
     (select l.custom_fields->>'usado_kilometros' as texto
        from crm_leads l
       where l.organization_id = $1 and l.contact_id = $2)`,
    [organizationId, contactId],
  );
  return { unidades, delCliente: numerosDelCliente(rows.map((r) => r.texto ?? "")) };
}
