import { describe, expect, it, vi } from "vitest";

import {
  canalEntraEnElSilencio,
  canalesDelSilencioSchema,
  normalizarCanales,
} from "@/lib/autoventa/canales-del-silencio";
import { triggerConfigSchema } from "@/lib/followup/api-schemas";
import {
  createSupabaseSilenceSweepDb,
  runSilenceSweep,
  type SilencePointer,
  type SilenceSweepDb,
} from "@/lib/followup/silence-sweep";

/**
 * FORK AUTOVENTA: EL GATILHO DE SILENCIO FILTRA POR CANAL.
 *
 * Medido en producción (22/12/2026): el día 1 del seguimiento de 14 días se
 * cancelaba en Instagram y Facebook con `messaging_window_closed`, porque Meta
 * solo deja escribir hasta 24 horas después del último mensaje del cliente.
 * El filtro separa los flujos por canal, y estos casos lo miden en la lectura
 * real del silencio (`createSupabaseSilenceSweepDb`), con el cliente falso de
 * `lib/followup/silence-sweep-pre-go-live.test.ts`.
 */
function supabaseComConversas(data: unknown[]) {
  const chain: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") return (resolve: (value: unknown) => unknown) => resolve({ data, error: null });
        return () => chain;
      },
    },
  );
  const org = { id: "org", status: "active", settings: {} };
  const orgChain: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "single" || prop === "maybeSingle") return async () => ({ data: org, error: null });
        if (prop === "then") return (resolve: (value: unknown) => unknown) => resolve({ data: [org], error: null });
        return () => orgChain;
      },
    },
  );
  return { from: (tabela: string) => (tabela === "organizations" ? orgChain : chain) } as never;
}

function conversa(contactId: string, channel: string | null, sentAt = "2026-12-21T10:00:00.000Z") {
  const conversationId = `conversation-${contactId}-${channel ?? "sin-canal"}`;
  return {
    id: conversationId,
    service_revision: 1,
    current_demanda_id: null,
    demandas: null,
    status: "open",
    contact_id: contactId,
    last_inbound_at: sentAt,
    channel_session_id: `sessao-${channel ?? "sin-canal"}`,
    channel,
    messages: [
      {
        organization_id: "org",
        contact_id: contactId,
        conversation_id: conversationId,
        service_revision: 1,
        demanda_id: null,
        demanda_revision: null,
        sent_at: sentAt,
      },
    ],
    contacts: { tags: [], is_blocked: false, ai_authorized_at: null, phone_number: null },
    sessao: { metadata: {} },
  };
}

const CORTE = "2026-12-22T10:00:00.000Z";

describe("filtro por canal del gatilho de silencio", () => {
  const conversas = [
    conversa("juan", "whatsapp"),
    conversa("ana", "instagram"),
    conversa("pedro", "facebook"),
  ];

  it("sin canales toma a todos, como siempre", async () => {
    const db = createSupabaseSilenceSweepDb(supabaseComConversas(conversas));
    const ids = await db.loadSilentContactIds("org", CORTE, []);
    expect(ids.sort()).toEqual(["ana", "juan", "pedro"]);
  });

  it("con canales toma solo a quien se calló en esos canales", async () => {
    const db = createSupabaseSilenceSweepDb(supabaseComConversas(conversas));
    expect(await db.loadSilentContactIds("org", CORTE, [], undefined, ["whatsapp"])).toEqual(["juan"]);
    const redes = await db.loadSilentContactIds("org", CORTE, [], undefined, ["instagram", "facebook"]);
    expect(redes.sort()).toEqual(["ana", "pedro"]);
  });

  it("decide el canal de la conversación del último mensaje del cliente, no el de otra", async () => {
    // Escribió primero por WhatsApp y después por Instagram: la ventana que
    // importa es la de Instagram, y el seguimiento de WhatsApp no lo toma.
    const db = createSupabaseSilenceSweepDb(
      supabaseComConversas([
        conversa("lucia", "whatsapp", "2026-12-20T10:00:00.000Z"),
        conversa("lucia", "instagram", "2026-12-21T10:00:00.000Z"),
      ]),
    );
    expect(await db.loadSilentContactIds("org", CORTE, [], undefined, ["whatsapp"])).toEqual([]);
    expect(await db.loadSilentContactIds("org", CORTE, [], undefined, ["instagram"])).toEqual(["lucia"]);
  });

  it("con filtro puesto, la conversación sin canal conocido queda afuera", async () => {
    const db = createSupabaseSilenceSweepDb(supabaseComConversas([conversa("sofia", null)]));
    expect(await db.loadSilentContactIds("org", CORTE, [], undefined, ["whatsapp"])).toEqual([]);
    expect(await db.loadSilentContactIds("org", CORTE, [])).toEqual(["sofia"]);
  });

  it("la regla pura: vacío es todos, desconocido con filtro es afuera", () => {
    expect(canalEntraEnElSilencio(undefined, "instagram")).toBe(true);
    expect(canalEntraEnElSilencio([], null)).toBe(true);
    expect(canalEntraEnElSilencio(["whatsapp"], "instagram")).toBe(false);
    expect(canalEntraEnElSilencio(["whatsapp"], null)).toBe(false);
    expect(canalEntraEnElSilencio(["instagram", "facebook"], "facebook")).toBe(true);
  });

  it("el esquema acepta solo canales de conversación, sin repetir", () => {
    expect(canalesDelSilencioSchema.safeParse(["whatsapp", "instagram"]).success).toBe(true);
    expect(canalesDelSilencioSchema.safeParse(["tiktok"]).success).toBe(false);
    expect(canalesDelSilencioSchema.safeParse(["whatsapp", "whatsapp"]).success).toBe(false);
    const base = { kind: "silence", params: { threshold_minutes: 1200 } };
    expect(triggerConfigSchema.safeParse(base).success).toBe(true);
    expect(triggerConfigSchema.safeParse({ ...base, params: { ...base.params, canales: ["facebook"] } }).success).toBe(true);
    expect(triggerConfigSchema.safeParse({ ...base, params: { ...base.params, canales: ["sms"] } }).success).toBe(false);
  });

  it("el editor guarda los canales en un orden fijo", () => {
    expect(normalizarCanales(["facebook", "whatsapp", "facebook"])).toEqual(["whatsapp", "facebook"]);
  });
});

describe("el barrido usa los canales del flujo", () => {
  it("le pasa a la lectura del silencio los canales del ponteiro", async () => {
    const pointer: SilencePointer = {
      id: "p-redes",
      organization_id: "org",
      active_version_id: "v-1",
      threshold_minutes: 1200,
      segments: [],
      canales: ["instagram", "facebook"],
    };
    const lectura = vi.fn(async () => [] as string[]);
    const db: SilenceSweepDb = {
      loadActiveSilencePointers: async () => [pointer],
      loadSilentContactIds: lectura,
      loadContatosComRetornoVivo: async () => new Set<string>(),
      loadEncerramentosDoFluxo: async () => new Map(),
      loadContatosComPessoaNoComando: async () => new Set<string>(),
      loadContatosComInscricaoViva: async () => new Set<string>(),
      loadTriggerNode: async () => ({ id: "t-1", pedeAgente: false }),
      loadContactIdsEmCooldown: async () => new Set<string>(),
      insertEnrollment: async () => ({ inserted: true }),
    };
    await runSilenceSweep({
      db,
      gateDb: { loadEnabledPublishedFollowupAgents: async () => [] },
      clock: () => new Date("2026-12-22T12:00:00Z"),
    });
    expect(lectura).toHaveBeenCalledWith("org", expect.any(String), [], undefined, ["instagram", "facebook"]);
  });

  it("los ponteiros activos traen los canales del trigger_config", async () => {
    const filas = [
      {
        id: "p-redes",
        organization_id: "org",
        active_version_id: "v-1",
        trigger_config: { kind: "silence", params: { threshold_minutes: 1200, canales: ["instagram"] } },
        handoff_policy: "cancel",
      },
      {
        id: "p-todos",
        organization_id: "org",
        active_version_id: "v-2",
        trigger_config: { kind: "silence", params: { threshold_minutes: 1440 } },
        handoff_policy: "cancel",
      },
    ];
    const db = createSupabaseSilenceSweepDb(supabaseComConversas(filas));
    const ponteros = await db.loadActiveSilencePointers();
    expect(ponteros.find((p) => p.id === "p-redes")?.canales).toEqual(["instagram"]);
    expect(ponteros.find((p) => p.id === "p-todos")).not.toHaveProperty("canales");
  });
});
