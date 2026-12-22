/**
 * Receptor falso, compatible con la API de chat de OpenRouter, para la prueba
 * en pantalla de la carga desde fotos SIN clave de un modelo con visión.
 *
 * Mide lo que sale de la instalación (cuántas imágenes viajan, con qué tipo, si
 * va el texto del mensaje y la herramienta `proponer_unidad`) y responde una
 * ficha FIJA. No mide qué tan bien lee un modelo real: eso queda declarado en
 * el mapa de recorridos como "no medido acá".
 *
 *   PUERTO=8788 pnpm exec tsx evidence/autoventa-carga-desde-fotos/receptor-falso.mts
 *
 * La instalación apunta acá con OPENROUTER_BASE_URL=http://127.0.0.1:8788/api/v1.
 * Cada pedido queda resumido en `evidence/autoventa-carga-desde-fotos/.receptor.json`.
 */
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";

const PUERTO = Number(process.env.PUERTO ?? 8788);
const REGISTRO = process.env.REGISTRO ?? "evidence/autoventa-carga-desde-fotos/.receptor.json";

interface Parte {
  type: string;
  text?: string;
  image_url?: { url: string };
}
interface Mensaje {
  role: string;
  content: string | Parte[] | null;
}

const pedidos: unknown[] = [];

/** Lo que "lee" el modelo falso: una Hilux con el precio en dólares y sin color. */
const FICHA = {
  marca: "Toyota",
  modelo: "Hilux",
  version: "SRV 4x4",
  anio: "2020",
  kilometros: "80.000 km",
  combustible: "Diesel",
  transmision: "Automática",
  color: null,
  condicion: "usado",
  precio: "U$S 30.000",
  moneda: null,
  descripcion: "Cuero, service oficial al día.",
  varios_vehiculos: false,
};

createServer((req, res) => {
  let cuerpo = "";
  req.on("data", (c) => (cuerpo += c));
  req.on("end", () => {
    if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
      res.writeHead(404).end();
      return;
    }
    const json = JSON.parse(cuerpo) as { model: string; messages: Mensaje[]; tools?: { function: { name: string } }[] };
    const partes = json.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []));
    const imagenes = partes.filter((p) => p.type === "image_url").map((p) => p.image_url!.url.slice(0, 23));
    const yaRespondio = json.messages.some((m) => m.role === "tool");
    pedidos.push({
      modelo: json.model,
      autorizacion_presente: Boolean(req.headers.authorization),
      imagenes,
      texto: partes.filter((p) => p.type === "text").map((p) => p.text),
      herramientas: (json.tools ?? []).map((t) => t.function.name),
      ya_respondio: yaRespondio,
    });
    writeFileSync(REGISTRO, JSON.stringify(pedidos, null, 2));

    const message = yaRespondio
      ? { role: "assistant", content: "Listo." }
      : {
          role: "assistant",
          content: null,
          tool_calls: [
            { id: "call_1", type: "function", function: { name: "proponer_unidad", arguments: JSON.stringify(FICHA) } },
          ],
        };
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        id: `gen-${pedidos.length}`,
        object: "chat.completion",
        created: Math.floor(Date.now() / 1000),
        model: json.model,
        choices: [{ index: 0, message, finish_reason: yaRespondio ? "stop" : "tool_calls" }],
        usage: { prompt_tokens: 1200, completion_tokens: 90, total_tokens: 1290 },
      }),
    );
  });
}).listen(PUERTO, "127.0.0.1", () => console.info(`receptor falso en http://127.0.0.1:${PUERTO}/api/v1`));
