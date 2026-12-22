/**
 * FORK AUTOVENTA: EL SEGUIMIENTO DEL INTERESADO QUE DEJÓ DE RESPONDER.
 *
 * Un modelo del catálogo de Seguimientos (`lib/followup/modelos`), listo para
 * instalar desde IA › Seguimientos › Modelos. Como todo modelo, nace como
 * borrador: instalarlo no le manda nada a nadie, y publicarlo es de una persona.
 *
 * La cadencia es la de la agencia, contada desde que el interesado se calló:
 *
 *   día 1   retomar, texto fijo
 *   día 3   aportar valor: la IA busca la unidad que consultó y manda sus fotos
 *   día 7   novedad: la IA busca en el stock algo en su rango de precio
 *   día 14  cierre amable, texto fijo
 *
 * El gatilho es un día de silencio del interesado, y solo después de que la
 * agencia le contestó (`exige_resposta_da_equipe`): si la última palabra la tuvo
 * el cliente, el que debe la respuesta es el vendedor, y "¿pudiste pensarlo?"
 * sería una falta de respeto. `max_silence_minutes` evita que al publicarlo
 * salga de golpe para todos los que están callados hace semanas, y
 * `max_enrollments_por_contato: 1` evita que la cadencia vuelva a empezar.
 *
 * La política de derivación es `cancel`: una conversación que pasó a un
 * vendedor sale del seguimiento para siempre, porque ahí manda la persona.
 * Cualquier respuesta del interesado también lo termina (`cancel_on_reply`).
 *
 * Los pasos de IA usan las herramientas del agente: la búsqueda de stock, con
 * el rango de precio de `lib/autoventa/rango-de-precio.ts`, y el envío con
 * fotos. Por eso el modelo pide un agente publicado con el seguimiento activado
 * (lo dice la pantalla), y en un número de la API oficial de WhatsApp el
 * publicador exige una plantilla aprobada de respaldo en esos pasos, porque
 * caen fuera de la ventana de 24 horas.
 */
import type { FlowEdge, FlowGraph, FlowNode } from "@/lib/followup/graph-schema";
import type { ModeloDeFollowup } from "@/lib/followup/modelos/tipos";
import { rotuloDaEspera } from "@/lib/followup/modelos/escada";

const DIA_MS = 86_400_000;

export const TEXTO_DIA_1 = "¡Hola! ¿Pudiste pensar lo del auto? Cualquier duda te ayudo.";

export const TEXTO_DIA_14 =
  "No te quiero molestar más. ¿Seguís buscando auto o ya lo resolviste? Así sé si te sigo avisando.";

export const INSTRUCCION_DIA_3 =
  "Pasaron unos días desde que el cliente dejó de responder. Retomá la charla sin presionar, en un " +
  "mensaje corto. Buscá en el stock la unidad que consultó. Si sigue disponible y tiene fotos, " +
  "mandásela con las fotos y uno o dos datos que le sirvan (año, kilómetros, versión). Si ya no está " +
  "disponible, no la ofrezcas: preguntale si quiere que le muestres algo parecido. No inventes " +
  "precios ni datos que no salgan de la búsqueda, y no repitas el mensaje anterior.";

export const INSTRUCCION_DIA_7 =
  "Tomá de la conversación el precio de la unidad que consultó o el presupuesto que dijo. Buscá en el " +
  "stock con un rango de precio (precio_min, precio_max y moneda) de hasta 15% más arriba o más " +
  "abajo, en la misma moneda, y elegí una sola unidad disponible distinta de la que ya vio. " +
  "Ofrecésela como novedad en un mensaje corto, con sus fotos. Si no hay ninguna en ese rango, no " +
  "ofrezcas algo fuera del presupuesto: preguntale si sigue buscando y con qué presupuesto. Si en la " +
  "conversación no hay precio ni presupuesto, preguntale qué presupuesto maneja.";

/** Un toque de la cadencia y cuánto espera la respuesta antes de pasar al siguiente. */
interface Toque {
  id: string;
  rotulo: string;
  config: Extract<FlowNode, { type: "action" }>["config"];
  esperaLaRespuestaMs: number;
}

const TOQUES: readonly Toque[] = [
  { id: "dia-1", rotulo: "Día 1 · Retomar", config: { mode: "text", body: TEXTO_DIA_1 }, esperaLaRespuestaMs: 2 * DIA_MS },
  {
    id: "dia-3",
    rotulo: "Día 3 · Aportar valor (IA)",
    config: { mode: "ai_message", prompt_hint: INSTRUCCION_DIA_3 },
    esperaLaRespuestaMs: 4 * DIA_MS,
  },
  {
    id: "dia-7",
    rotulo: "Día 7 · Novedad en su rango (IA)",
    config: { mode: "ai_message", prompt_hint: INSTRUCCION_DIA_7 },
    esperaLaRespuestaMs: 7 * DIA_MS,
  },
  { id: "dia-14", rotulo: "Día 14 · Cierre amable", config: { mode: "text", body: TEXTO_DIA_14 }, esperaLaRespuestaMs: 2 * DIA_MS },
];

const COLUNA = 260;

function aresta(source: string, target: string, condition: FlowEdge["condition"] = { type: "always" }): FlowEdge {
  const sufixo = condition.type === "branch" ? condition.branch_id : "segue";
  return { id: `${source}__${target}__${sufixo}`, source, target, priority: 0, condition };
}

/**
 * El grafo: cada toque es un mensaje seguido de una espera de respuesta. Sin
 * respuesta, sigue al toque siguiente; con el último, termina. Las salidas
 * "ya compró" y "respondió" existen porque el publicador exige cubrir todas
 * las salidas, aunque con `cancel_on_reply` la primera respuesta termina el
 * seguimiento antes de que el nodo elija camino.
 */
function montarGrafo(): FlowGraph {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  let coluna = 0;
  const x = () => COLUNA * coluna++;

  const INICIO = "inicio";
  const FIM_COMPROU = "fin-ya-compro";
  const FIM_RESPONDEU = "fin-respondio";
  const FIM_ESGOTOU = "fin-sin-respuesta";

  nodes.push({ id: INICIO, type: "trigger", label: "Inicio", position: { x: x(), y: 0 }, config: {} });

  TOQUES.forEach((toque, i) => {
    const resposta = `respuesta-${toque.id}`;
    nodes.push(
      { id: toque.id, type: "action", label: toque.rotulo, position: { x: x(), y: 0 }, config: toque.config },
      {
        id: resposta,
        type: "match_reply",
        label: `Espera la respuesta · ${rotuloDaEspera(toque.esperaLaRespuestaMs).replace("Espera ", "")}`,
        position: { x: x(), y: 0 },
        config: {
          branches: [{ id: "ya_compro", label: "Ya compró", op: "contains", pattern: "ya compr" }],
          grace_timeout_ms: toque.esperaLaRespuestaMs,
        },
      },
    );
    edges.push(aresta(i === 0 ? INICIO : `respuesta-${TOQUES[i - 1]!.id}`, toque.id, i === 0 ? { type: "always" } : { type: "branch", branch_id: "no_reply" }));
    edges.push(aresta(toque.id, resposta));
    edges.push(aresta(resposta, FIM_COMPROU, { type: "branch", branch_id: "ya_compro" }));
    edges.push(aresta(resposta, FIM_RESPONDEU, { type: "always" }));
    if (i === TOQUES.length - 1) edges.push(aresta(resposta, FIM_ESGOTOU, { type: "branch", branch_id: "no_reply" }));
  });

  const xFim = COLUNA * coluna;
  nodes.push(
    {
      id: FIM_COMPROU,
      type: "end",
      label: "Fin: ya compró",
      position: { x: xFim, y: -200 },
      config: { outcome: "custom", note: "Dijo que ya compró: pasá la operación a Perdido." },
    },
    {
      id: FIM_RESPONDEU,
      type: "end",
      label: "Fin: respondió",
      position: { x: xFim, y: 0 },
      config: { outcome: "custom", note: "El interesado respondió: sigue la conversación quien atiende." },
    },
    {
      id: FIM_ESGOTOU,
      type: "end",
      label: "Fin: sin respuesta",
      position: { x: xFim, y: 200 },
      config: { outcome: "exhausted" },
    },
  );

  return { nodes, edges };
}

export const MODELOS_DE_CONCESIONARIA: readonly ModeloDeFollowup[] = [
  {
    id: "concesionaria-interesado-14-dias",
    nicho: "concesionaria",
    nome: "Interesado · seguimiento de 14 días",
    jornada: "Interessado sem resposta",
    resumo: "O interessado perguntou por um carro, a agência respondeu e ele parou de responder.",
    oQueDispara: "Um dia sem resposta do interessado depois que a agência respondeu.",
    pedeEtapa: false,
    handoffPolicy: "cancel",
    gatilho: () => ({
      kind: "silence",
      params: {
        threshold_minutes: 24 * 60,
        max_silence_minutes: 2 * 24 * 60,
        exige_resposta_da_equipe: true,
        max_enrollments_por_contato: 1,
      },
      cancel_on_reply: true,
    }),
    grafo: montarGrafo(),
  },
];
