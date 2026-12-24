/**
 * Un WhatsApp de mentira: contesta lo que el sistema le pide a WAHA y anota cada
 * mensaje de texto que habría salido, en `.enviados.jsonl`.
 *
 *   pnpm exec tsx evidence/autoventa-cotizador/waha-de-mentira.mts
 */
import { randomUUID } from "node:crypto";
import { appendFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const REGISTRO = "evidence/autoventa-cotizador/.enviados.jsonl";
writeFileSync(REGISTRO, "");
createServer(async (req, res) => {
  const partes: Buffer[] = [];
  for await (const p of req) partes.push(p as Buffer);
  const ruta = new URL(req.url ?? "/", "http://x").pathname;
  const responder = (cuerpo: unknown) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(cuerpo));
  };
  if (req.method === "POST" && ruta === "/api/sendText") {
    const { chatId, text, session } = JSON.parse(Buffer.concat(partes).toString("utf8")) as Record<string, string>;
    appendFileSync(REGISTRO, `${JSON.stringify({ session, chatId, text, a: new Date().toISOString() })}\n`);
    return responder({ id: `true_${chatId}_3EB0${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}` });
  }
  if (ruta === "/api/sessions") return responder(["a", "b"].map((l) => ({ name: `qa-cotizador-${l}`, status: "WORKING" })));
  if (/^\/api\/sessions\/[^/]+$/.test(ruta)) return responder({ name: ruta.split("/").pop(), status: "WORKING", config: {}, me: null });
  return responder(ruta.endsWith("/check-exists") ? { numberExists: true } : {});
}).listen(3999, "127.0.0.1", () => console.info("WhatsApp de mentira en 3999"));
