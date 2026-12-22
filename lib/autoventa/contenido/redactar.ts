/**
 * Lo que se le pide a la IA para el calendario de contenido (fork AutoVenta, F3).
 *
 * El código ya decidió fecha, formato y pilar (`reglas.ts`); el modelo escribe.
 * Sale por `runModelCall`, así que usa el modelo y la clave de la organización,
 * respeta su presupuesto y deja el costo en `llm_calls`.
 */
import { tool, type ModelMessage } from "ai";
import type pg from "pg";
import { z } from "zod";

import type { LlmEdgeConfig } from "@/lib/agent-engine/edge/llm/credentials";
import { runModelCall } from "@/lib/agent-engine/edge/llm/run-model-call";
import type { Ficha } from "@/lib/autoventa/ficha";
import { formatCents } from "@/lib/money";

import {
  controlarTextos,
  esquemaTextos,
  type Formato,
  type Lugar,
  type Problema,
  type Textos,
  type Unidad,
} from "./reglas";

export type Redactada = Textos & { n: number; product_id: string | null };
export type Conexion = { pool: pg.Pool; cfg: LlmEdgeConfig; tenantId: string };

const COMO_ES: Record<Formato, string> = {
  reel: "Reel: video vertical con guion hablado de 20 a 40 segundos, en líneas cortas, una idea por línea.",
  post: "Post: UNA foto con poco texto encima, no es un video. El guion es solo ese texto (hasta 25 palabras). El plano dice qué foto sacar.",
  carrusel:
    "Carrusel: de 4 a 6 imágenes fijas, no es un video. El guion es el texto de cada placa, en su línea, empezando con «Placa 1:» (hasta 25 palabras por placa). que_mostrar dice qué foto va en cada una.",
  historia: "Historia: de 1 a 3 pantallas verticales de pocos segundos. El guion es lo que se dice o se escribe en cada una.",
};

const lineas = (titulo: string, xs: readonly string[] | undefined) =>
  xs && xs.length > 0 ? `${titulo}: ${xs.join("; ")}` : null;

export function sistema(ficha: Ficha): string {
  const { marca, negocio, contenido } = ficha;
  const datos = [
    marca.tono ? `Tono: ${marca.tono}` : null,
    lineas("Palabras que usa", marca.palabras_si),
    lineas("Palabras y frases PROHIBIDAS", marca.palabras_no),
    lineas("Zona de venta", negocio.zona_de_venta),
    negocio.direccion ? `Dirección: ${negocio.direccion}` : null,
    negocio.horarios ? `Horarios: ${negocio.horarios}` : null,
    negocio.que_vende ? `Vende: ${negocio.que_vende === "ambos" ? "0 km y usados" : negocio.que_vende}` : null,
    contenido.llamado_a_la_accion ? `Llamado a la acción principal: ${contenido.llamado_a_la_accion}` : null,
  ].filter(Boolean);

  return `Escribís el contenido de Instagram de una agencia de autos de Argentina. Lo graba el equipo de la agencia con el celular, así que tiene que sonar a una persona hablando y no a una publicidad.

LA AGENCIA
${datos.join("\n")}

CÓMO SE ESCRIBE
- Español rioplatense con voseo (mirá, fijate, tenés). Frases cortas, sin relleno ni signos de más.
- El gancho es la primera frase y tiene que dar un motivo concreto para quedarse: una duda real, un error común o un dato del auto. Nada de "¿Buscás tu próximo auto?".
- Cada pieza deja algo útil aunque la persona no compre. Una sola idea por pieza.
- El copy acompaña la pieza sin repetir el guion. Cerralo con un solo llamado a la acción, que tenga que ver con el tema. La dirección y el horario van solo si la pieza invita a pasar por el salón, y una sola vez. Hasta 3 hashtags, o ninguno.
- Releé cada frase antes de entregar: tiene que ser algo que una persona diría en voz alta y se entienda a la primera.
- La grabación tiene que poder hacerla una persona sola con el celular: plano (cómo se filma), lugar (dónde) y que_mostrar (qué se ve, paso a paso).

LO QUE NO SE PUEDE
- No inventes nada: ni clientes, ni testimonios, ni entregas, ni cantidades, ni promociones, ni requisitos o papeles que pide la agencia.
- De una unidad solo sabés lo que dicen sus datos. No afirmes que tiene el service al día, único dueño, papeles en regla ni buen estado: si suma, escribilo como [completar: confirmar service]. Las palabras que usa la agencia son una forma de hablar, no datos de un auto.
- Las unidades están A LA VENTA. Nunca las muestres como vendidas o entregadas, y no elijas unidad si el tema es una entrega o un testimonio.
- Los consejos tienen que valer para cualquier auto y ser de sentido común. Si dudás de un dato técnico, legal o de trámites, no lo pongas.
- Precio, kilómetros y año se escriben solo si están en los datos de la unidad elegida, exactos. Sin unidad elegida, no escribas ningún importe ni pongas ejemplos con plata.
- No escribas porcentajes, tasas ni cuotas.
- No prometas que aprueban un crédito ni cuánto vale un usado: eso lo ve una persona de la agencia.
- Si el tema es una entrega o un testimonio, no cuentes una historia: armá las preguntas para que la cuente el cliente a cámara (qué manejaba antes, qué lo hizo decidirse) y dejá [completar: qué va ahí] donde va lo suyo. En que_mostrar explicá cómo conseguirlo y que hay que pedirle permiso para publicarlo.`;
}

function describirUnidad(u: Unidad, ref: string): string {
  const partes = [
    u.nombre,
    u.condicion === "0km" ? "0 km" : "usado",
    u.anio ? `año ${u.anio}` : null,
    u.kilometros !== null && u.condicion !== "0km" ? `${u.kilometros.toLocaleString("es-AR")} km` : null,
    u.combustible,
    u.transmision ? `caja ${u.transmision}` : null,
    u.color ? `color ${u.color}` : null,
    u.precio_cents > 0
      ? `${u.tipo_de_precio === "entrega" ? "entrega (no es el precio total, decilo siempre como entrega)" : "precio"} ${formatCents(u.precio_cents, u.moneda)}`
      : "sin precio cargado",
  ];
  return `${ref}: ${partes.filter(Boolean).join(", ")}`;
}

/** El problema dicho para que el modelo lo corrija. */
export function explicarProblema(p: Problema): string {
  switch (p.tipo) {
    case "palabra":
      return `usa «${p.detalle}», que la agencia no quiere`;
    case "importe":
      return `escribe el importe «${p.detalle}», que no es el precio de la unidad elegida`;
    case "kilometros":
      return `escribe «${p.detalle}», que no son los kilómetros de la unidad`;
    case "porcentaje":
      return `escribe el porcentaje «${p.detalle}»`;
    case "estado":
      return `afirma «${p.detalle}» de la unidad, y ese dato no está cargado`;
    case "promesa":
      return `promete algo que la agencia no puede asegurar: «${p.detalle}»`;
  }
}

const esquemaPieza = esquemaTextos.extend({
  n: z.number().int().describe("el número de la publicación pedida"),
  unidad: z.string().nullable().describe("la referencia de la unidad (U1, U2…) o null si no habla de una en particular"),
});

/** `semana` son todas las publicaciones de la semana, para que cada una busque un ángulo propio. */
type Pedido = { lugares: Lugar[]; semana: Lugar[]; unidades: Unidad[]; evitar: string[]; correcciones?: string[]; huso: string };

async function pedirTanda(c: Conexion, ficha: Ficha, p: Pedido): Promise<Map<number, Redactada>> {
  const dia = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: p.huso });
  const refs = new Map(p.unidades.map((u, i) => [`U${i + 1}`, u]));
  const otras = p.semana.filter((l) => !p.lugares.includes(l));
  const contenido = [
    "Escribí estas publicaciones:",
    ...p.lugares.map((l) => `${l.n}. ${dia.format(new Date(l.prevista_para))}. Tema: ${l.pilar}. ${COMO_ES[l.formato]}`),
    ...(otras.length > 0
      ? ["", `Esa semana también salen, no te pises con ellas:\n${otras.map((l) => `- ${l.formato} sobre ${l.pilar}`).join("\n")}`]
      : []),
    "",
    refs.size > 0
      ? `Unidades disponibles hoy (elegí una solo si el tema lo pide, y no repitas unidad):\n${[...refs].map(([r, u]) => describirUnidad(u, r)).join("\n")}`
      : "No hay unidades cargadas en el stock: no nombres ningún auto como disponible.",
    ...(p.evitar.length > 0 ? ["", `Ya se usaron estos ganchos, buscá otra idea:\n${p.evitar.map((g) => `- ${g}`).join("\n")}`] : []),
    ...(p.correcciones?.length ? ["", `En el intento anterior falló esto, corregilo:\n${p.correcciones.join("\n")}`] : []),
    "",
    "Llamá SIEMPRE a la herramienta entregar_publicaciones, con todas las publicaciones pedidas.",
  ].join("\n");
  const messages: ModelMessage[] = [{ role: "user", content: contenido }];

  const { result } = await runModelCall(c.pool, c.cfg, {
    tenantId: c.tenantId,
    purpose: "contenido_semana",
    system: sistema(ficha),
    messages,
    tools: {
      entregar_publicaciones: tool({
        inputSchema: z.object({ publicaciones: z.array(esquemaPieza) }),
        execute: async (args) => args,
      }),
    },
  });

  // Pieza por pieza: una mal formada no tira las otras de la tanda.
  const entrada = result.toolCalls?.find((x: { toolName: string }) => x.toolName === "entregar_publicaciones") as
    | { input?: { publicaciones?: unknown } }
    | undefined;
  const crudas = Array.isArray(entrada?.input?.publicaciones) ? entrada.input.publicaciones : [];
  const pedidas = new Set(p.lugares.map((l) => l.n));
  const out = new Map<number, Redactada>();
  for (const cruda of crudas) {
    const r = esquemaPieza.safeParse(cruda);
    if (!r.success || !pedidas.has(r.data.n)) continue;
    const { unidad, ...textos } = r.data;
    out.set(r.data.n, { ...textos, product_id: unidad ? (refs.get(unidad)?.id ?? null) : null });
  }
  return out;
}

/** Redacta una tanda y rehace una sola vez lo que faltó o no pasó el control. */
export async function redactarTanda(
  c: Conexion,
  ficha: Ficha,
  p: Omit<Pedido, "correcciones">,
): Promise<Redactada[] | null> {
  const porId = new Map(p.unidades.map((u) => [u.id, u]));
  const problemas = (r: Redactada) =>
    controlarTextos(r, r.product_id ? (porId.get(r.product_id) ?? null) : null, ficha.marca.palabras_no);

  const listas = await pedirTanda(c, ficha, p);
  const correcciones: string[] = [];
  const rehacer = p.lugares.filter((l) => {
    const r = listas.get(l.n);
    if (!r) {
      correcciones.push(`${l.n}: no llegó completa`);
      return true;
    }
    const ps = problemas(r);
    if (ps.length > 0) correcciones.push(`${l.n}: ${ps.map(explicarProblema).join("; ")}`);
    return ps.length > 0;
  });

  if (rehacer.length > 0) {
    const segunda = await pedirTanda(c, ficha, { ...p, lugares: rehacer, correcciones });
    for (const [n, nueva] of segunda) {
      const vieja = listas.get(n);
      // Lo que siga mal se muestra como aviso en la tarjeta, antes de aprobar.
      if (!vieja || problemas(nueva).length <= problemas(vieja).length) listas.set(n, nueva);
    }
  }
  const completas = p.lugares.map((l) => listas.get(l.n));
  return completas.every((r) => r !== undefined) ? (completas as Redactada[]) : null;
}

/** Rehace UNA publicación según el comentario de quien revisa. */
export async function redactarOtraVersion(
  c: Conexion,
  ficha: Ficha,
  p: { formato: Formato; pilar: string; actual: Textos; unidad: Unidad | null; comentario: string },
): Promise<Textos | null> {
  const base = [
    `Tema: ${p.pilar}. ${COMO_ES[p.formato]}`,
    p.unidad ? `Unidad elegida: ${describirUnidad(p.unidad, "U1")}` : "No tiene unidad elegida.",
    "",
    `Versión actual:\n${JSON.stringify(p.actual, null, 1)}`,
    "",
    `Quien revisa pidió este cambio:\n${p.comentario}`,
    "",
    "Hacé ese cambio y dejá lo que ya funciona. Si el pedido choca con lo que no se puede, cumplí la parte que sí se puede.",
    "Llamá SIEMPRE a la herramienta entregar_version.",
  ].join("\n");

  let mejor: { textos: Textos; problemas: Problema[] } | null = null;
  for (let intento = 0; intento < 2; intento++) {
    const correccion = mejor ? `\n\nEn el intento anterior falló esto, corregilo: ${mejor.problemas.map(explicarProblema).join("; ")}` : "";
    const { result } = await runModelCall(c.pool, c.cfg, {
      tenantId: c.tenantId,
      purpose: "contenido_otra_version",
      system: sistema(ficha),
      messages: [{ role: "user", content: base + correccion }],
      tools: { entregar_version: tool({ inputSchema: esquemaTextos, execute: async (args) => args }) },
    });
    const llamada = result.toolCalls?.find((x: { toolName: string }) => x.toolName === "entregar_version");
    const r = esquemaTextos.safeParse((llamada as { input?: unknown } | undefined)?.input);
    if (!r.success) continue;
    const problemas = controlarTextos(r.data, p.unidad, ficha.marca.palabras_no);
    if (!mejor || problemas.length <= mejor.problemas.length) mejor = { textos: r.data, problemas };
    if (problemas.length === 0) break;
  }
  return mejor?.textos ?? null;
}
