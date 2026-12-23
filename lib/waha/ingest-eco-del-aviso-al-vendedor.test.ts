import { expect, it, vi, describe } from "vitest";

vi.mock("@/lib/audit", () => ({ audit: vi.fn() }));

import { textoDoAvisoHandoff } from "@/lib/escalacao/aviso-de-handoff";
import { limparCacheDoNumeroInterno } from "@/lib/escalacao/numero-interno-de-aviso";
import { dispatchWahaEvent } from "@/lib/waha/ingest";

const LUCAS = "+5492990000001";
const EMPRESA = "+5492990000009";
const AVISO = textoDoAvisoHandoff("https://crm.ejemplo.test", "20000000-0000-4000-8000-000000000002", { idioma: "es" })!;

/** Entra por el camino de producción: el webhook de WAHA. */
async function llegaDeWaha(opciones: { modo: string; body: string }) {
  limparCacheDoNumeroInterno();
  const rpcs: string[] = [];
  const consulta = (data: unknown) => {
    const q: Record<string, unknown> = {
      maybeSingle: async () => ({ data: Array.isArray(data) ? null : data, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(ok({ data: data ?? [], error: null })),
    };
    for (const m of ["select", "eq", "in", "is", "not", "neq", "gte", "order", "limit", "update", "insert", "delete"]) q[m] = () => q;
    return q;
  };
  const admin = {
    from: (tabla: string) => {
      if (tabla === "config_aviso_de_caso") return consulta({ telefone_destino: EMPRESA, destino_jid: null, destino_modo: opciones.modo });
      if (tabla === "user_organizations") return consulta([{ whatsapp_e164: LUCAS }]);
      return consulta(null);
    },
    rpc: async (fn: string) => {
      rpcs.push(fn);
      if (fn === "fn_upsert_wa_contact") return { data: "contacto-1", error: null };
      if (fn === "fn_upsert_wa_conversation") return { data: "conversacion-1", error: null };
      return { data: null, error: null };
    },
  };
  const chat = "5492990000001@c.us";
  await dispatchWahaEvent(
    admin as never,
    { id: "sesion-1", organization_id: "org-1" } as never,
    { event: "message.any", session: "default", payload: {
      id: `true_${chat}_3EB0AA`, to: chat, fromMe: true, body: opciones.body, timestamp: 1_760_000_000 } } as never,
    "req-1",
  );
  return rpcs;
}

describe("la copia del aviso que devuelve WhatsApp", () => {
  it("no crea contacto ni conversación con el vendedor", async () => {
    const rpcs = await llegaDeWaha({ modo: "responsavel", body: AVISO });
    expect(rpcs).not.toContain("fn_upsert_wa_contact");
    expect(rpcs).not.toContain("fn_upsert_wa_conversation");
    expect(rpcs).toContain("fn_contar_mensagem_ignorada");
  });

  it("CONTROL: lo que se le escribe al vendedor como cliente sigue entrando", async () => {
    const rpcs = await llegaDeWaha({ modo: "responsavel", body: "Te paso el precio de la Amarok" });
    expect(rpcs).toContain("fn_upsert_wa_contact");
    expect(rpcs).toContain("fn_upsert_wa_conversation");
  });
});
