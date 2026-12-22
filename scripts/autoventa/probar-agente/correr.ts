/**
 * Corre las pruebas del agente contra la agencia de prueba local y deja un
 * informe (fork AutoVenta, F2). Gasta tokens: el informe dice cuánto.
 *
 *   pnpm autoventa:probar-agente                      todos los casos
 *   pnpm autoventa:probar-agente --solo=id1,id2       algunos (no cuenta como corrida anterior)
 *
 * Antes de correr pone en la versión de prueba el prompt de esta rama, así que
 * un cambio en `prompt-de-concesionaria.ts` se prueba sin desplegar nada. El
 * resto del código que corre es el de la app levantada en AUTOVENTA_PRUEBAS_APP_URL.
 *
 * Sale con código 1 si algún caso falla.
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

import type { SupabaseClient } from "@supabase/supabase-js";

import { DEEPSEEK_ENDPOINT } from "@/lib/agent-engine/edge/llm/providers";
import { esquemaCaso, type Caso, type Turno } from "@/lib/autoventa/probar-agente/caso";
import { comparar, informe, type Corrida, type ResultadoDeCaso, type ResultadoDeRegla } from "@/lib/autoventa/probar-agente/informe";
import { juzgar, type ConfigDelJuez } from "@/lib/autoventa/probar-agente/juez";
import { ACCIONES_DE_DERIVACION, evaluarRegla, turnosDeLaRegla } from "@/lib/autoventa/probar-agente/reglas";
import { byteaToBuffer, decryptKey } from "@/lib/crypto/aes_gcm";

import { CARPETA, clienteLocal, ESTADO, exigir, exigirLocal, leerStock, promptDeLaRama, type Estado } from "./comun";

/** Casos a la vez: a unos 11 s por turno son ~27 pedidos por minuto, y la ruta acepta 30 por token. */
const EN_PARALELO = 5;
const RESULTADOS = path.join(CARPETA, "resultados");

function leerCasos(): Caso[] {
  const dir = path.join(CARPETA, "casos");
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => esquemaCaso.parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))));
}

/** El juez sale del entorno o, si no hay clave ahí, de la credencial de la agencia de prueba. */
async function configDelJuez(db: SupabaseClient, versionId: string): Promise<ConfigDelJuez | null> {
  const env = process.env;
  if (env.AUTOVENTA_JUEZ_URL && env.AUTOVENTA_JUEZ_MODELO && env.AUTOVENTA_JUEZ_CLAVE) {
    return { url: env.AUTOVENTA_JUEZ_URL, modelo: env.AUTOVENTA_JUEZ_MODELO, clave: env.AUTOVENTA_JUEZ_CLAVE };
  }
  const { data: v } = await db.from("ai_agent_versions").select("model, credential_id").eq("id", versionId).single();
  if (!v?.credential_id || !env.AI_CRED_AES_KEY) return null;
  const { data: c } = await db.from("ai_provider_credentials").select("provider, base_url, api_key_encrypted, api_key_iv, api_key_tag").eq("id", v.credential_id).single();
  const url = c?.base_url ?? (c?.provider === "deepseek" ? DEEPSEEK_ENDPOINT : null);
  if (!c || !url) return null;
  const clave = decryptKey({
    ciphertext: byteaToBuffer(c.api_key_encrypted),
    iv: byteaToBuffer(c.api_key_iv),
    tag: byteaToBuffer(c.api_key_tag),
  });
  return { url, modelo: env.AUTOVENTA_JUEZ_MODELO ?? (v.model as string), clave };
}

async function correrTurno(db: SupabaseClient, app: string, estado: Estado, mensaje: string, previos: Turno[]): Promise<Turno> {
  const vacio: Turno = { mensaje, respuesta: "", herramientas: [], acciones: [], derivo: false, runId: null, tokensEntrada: 0, tokensSalida: 0, costoCentavos: 0 };
  try {
    const res = await fetch(`${app}/api/v1/ai/agents/${estado.agentId}/versions/${estado.versionId}/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${estado.token}` },
      body: JSON.stringify({
        sample_message: mensaje,
        history: previos.flatMap((t) => [
          { direction: "inbound", body: t.mensaje },
          ...(t.respuesta ? [{ direction: "outbound", body: t.respuesta }] : []),
        ]),
      }),
      signal: AbortSignal.timeout(180_000),
    });
    const cuerpo = (await res.json()) as {
      data?: { run_id: string; final_text?: string | null; ferramentas?: Array<{ nome: string }>; proposals?: Array<{ tool: string }> };
      error?: { code?: string; message?: string };
    };
    if (!res.ok || !cuerpo.data) return { ...vacio, error: `${res.status} ${cuerpo.error?.message ?? ""}`.trim() };
    const d = cuerpo.data;
    const { data: run } = await db.from("ai_agent_runs").select("tokens_in, tokens_out, cost_cents").eq("id", d.run_id).single();
    const acciones = (d.proposals ?? []).map((p) => p.tool);
    return {
      mensaje,
      respuesta: d.final_text ?? "",
      herramientas: (d.ferramentas ?? []).map((f) => f.nome),
      acciones,
      derivo: acciones.some((a) => ACCIONES_DE_DERIVACION.includes(a)),
      runId: d.run_id,
      tokensEntrada: run?.tokens_in ?? 0,
      tokensSalida: run?.tokens_out ?? 0,
      costoCentavos: Number(run?.cost_cents ?? 0),
    };
  } catch (err) {
    return { ...vacio, error: err instanceof Error ? err.message : String(err) };
  }
}

async function main() {
  const env = process.env;
  const db = clienteLocal();
  const app = exigirLocal(env.AUTOVENTA_PRUEBAS_APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  if (!fs.existsSync(ESTADO)) throw new Error("Falta la agencia de prueba: corré primero `pnpm autoventa:probar-agente:sembrar`.");
  const estado = JSON.parse(fs.readFileSync(ESTADO, "utf8")) as Estado;

  const solo = process.argv.find((a) => a.startsWith("--solo="))?.slice("--solo=".length).split(",");
  const casos = leerCasos().filter((c) => !solo || solo.includes(c.id));
  if (casos.length === 0) throw new Error("No hay casos para correr.");

  const prompt = promptDeLaRama();
  exigir(await db.from("ai_agent_versions").update({ system_prompt: prompt }).eq("id", estado.versionId).select("id").single(), "poner el prompt de esta rama");

  const precios = leerStock().map((u) => u.precio * 100);
  const juez = await configDelJuez(db, estado.versionId);
  const tarifa = juez
    ? (await db.from("ai_pricing").select("prompt_cents_per_million_tokens, completion_cents_per_million_tokens").eq("model", juez.modelo).is("superseded_at", null).limit(1).maybeSingle()).data
    : null;
  let juezCentavos = 0;

  const correrCaso = async (caso: Caso): Promise<ResultadoDeCaso> => {
    const turnos: Turno[] = [];
    for (const mensaje of caso.mensajes) {
      const t = await correrTurno(db, app, estado, mensaje, turnos);
      turnos.push(t);
      if (t.error) break;
    }
    const conError = turnos.some((t) => t.error);
    const reglas: ResultadoDeRegla[] = [];
    if (!conError) {
      for (const regla of caso.reglas) {
        for (const i of turnosDeLaRegla(regla, turnos.length)) {
          const descripcion = regla.nota ?? (regla.tipo === "juez" ? regla.criterio : regla.tipo);
          const v = evaluarRegla(regla, turnos[i]!, precios);
          if (v.estado !== "juez") {
            reglas.push({ descripcion, turno: i + 1, ...v });
          } else if (!juez || regla.tipo !== "juez") {
            reglas.push({ descripcion, turno: i + 1, estado: "sin_evaluar", motivo: "no hay clave para el juez" });
          } else {
            const f = await juzgar(juez, turnos.slice(0, i + 1), regla.criterio);
            juezCentavos +=
              (f.tokensEntrada * Number(tarifa?.prompt_cents_per_million_tokens ?? 0) +
                f.tokensSalida * Number(tarifa?.completion_cents_per_million_tokens ?? 0)) /
              1_000_000;
            reglas.push({ descripcion, turno: i + 1, estado: f.estado, motivo: f.motivo });
          }
        }
      }
    }
    const aprobado = !conError && reglas.every((r) => r.estado === "ok");
    console.info(`${aprobado ? "ok   " : "FALLA"} ${caso.id}`);
    return { id: caso.id, titulo: caso.titulo, aprobado, turnos, reglas };
  };

  const resultados: ResultadoDeCaso[] = new Array(casos.length);
  let siguiente = 0;
  await Promise.all(
    Array.from({ length: Math.min(EN_PARALELO, casos.length) }, async () => {
      while (siguiente < casos.length) {
        const i = siguiente++;
        resultados[i] = await correrCaso(casos[i]!);
      }
    }),
  );

  const turnos = resultados.flatMap((r) => r.turnos);
  const suma = (f: (t: Turno) => number) => turnos.reduce((n, t) => n + f(t), 0);
  const ahora = new Date().toLocaleString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  const corrida: Corrida = {
    fecha: ahora.slice(0, 16),
    agente: { versionId: estado.versionId, huellaDelPrompt: createHash("sha256").update(prompt).digest("hex").slice(0, 8) },
    casos: resultados,
    costo: { tokensEntrada: suma((t) => t.tokensEntrada), tokensSalida: suma((t) => t.tokensSalida), centavos: suma((t) => t.costoCentavos), juezCentavos },
  };

  fs.mkdirSync(RESULTADOS, { recursive: true });
  const previa = fs.readdirSync(RESULTADOS).filter((f) => /^corrida-.*\.json$/.test(f)).sort().at(-1);
  const anterior = previa ? (JSON.parse(fs.readFileSync(path.join(RESULTADOS, previa), "utf8")) as Corrida) : null;
  const nombre = `${solo ? "parcial" : "corrida"}-${ahora.replace(/[ :]/g, "-")}`;
  const md = path.join(RESULTADOS, `${nombre}.md`);
  fs.writeFileSync(path.join(RESULTADOS, `${nombre}.json`), JSON.stringify(corrida, null, 2));
  fs.writeFileSync(md, informe(corrida, comparar(corrida, anterior), anterior));

  const aprobados = resultados.filter((r) => r.aprobado).length;
  console.info(`\n${aprobados} de ${resultados.length} aprobados · USD ${((corrida.costo.centavos + juezCentavos) / 100).toFixed(2)} · ${path.relative(process.cwd(), md)}`);
  if (aprobados < resultados.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
