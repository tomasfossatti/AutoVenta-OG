/**
 * "Responder em cima" num GRUPO grava `reply_to_message_id`, como a conversa
 * individual já gravava (#2474). Fork AutoVenta: é o que deixa a etapa 4 do
 * stock por fotos saber a qual auto se refere um "vendida" respondido em cima
 * da foto, sem adivinhar pelo nome.
 *
 * O ingest do grupo resolve a citação DENTRO da conversa do grupo; o id que o
 * provedor manda pode vir nu (`stanzaId`) ou completo, com o participante.
 */
import { describe, expect, it, vi } from "vitest";

import { criarIngestDeGrupoDb, gravarMensagemDeGrupo, idDaMensagemCitadaNoGrupo, type EntradaDeGrupo, type IngestDeGrupoDb } from "./ingest";

const ORG = "11111111-1111-4111-8111-111111111111";
const SESS = "22222222-2222-4222-8222-222222222222";
const MSG = "3EB0A1B2C3D4E5F6A7B8C9D0";

const entrada = (o: Partial<EntradaDeGrupo> = {}): EntradaDeGrupo => ({
  organizationId: ORG,
  channelSessionId: SESS,
  groupChatId: "1@g.us",
  direction: "inbound",
  externalId: "false_1@g.us_NOVA0000000000000000_5491100000000@c.us",
  type: "text",
  body: "vendida",
  mediaUrl: null,
  mediaMime: null,
  sentAt: "2026-12-22T12:00:00.000Z",
  remetente: { name: "Carlos", phone: "+5491100000000", lid: null },
  rawType: "chat",
  ...o,
});

function db(citada: string | null = "msg-foto") {
  return {
    grupoLigado: vi.fn<IngestDeGrupoDb["grupoLigado"]>(async () => ({
      id: "g1",
      subject: "Stock",
      contactId: "c",
      conversationId: "v",
      iaResponde: false,
    })),
    criarContatoDoGrupo: vi.fn<IngestDeGrupoDb["criarContatoDoGrupo"]>(async () => "c"),
    criarConversaDoGrupo: vi.fn<IngestDeGrupoDb["criarConversaDoGrupo"]>(async () => "v"),
    vincular: vi.fn<IngestDeGrupoDb["vincular"]>(async () => {}),
    inserirMensagem: vi.fn<IngestDeGrupoDb["inserirMensagem"]>(async () => ({ status: "ok", messageId: "m1" })),
    marcarConversa: vi.fn<IngestDeGrupoDb["marcarConversa"]>(async () => {}),
    reabrirSeFechada: vi.fn<IngestDeGrupoDb["reabrirSeFechada"]>(async () => {}),
    pedirDespachoDeIa: vi.fn<IngestDeGrupoDb["pedirDespachoDeIa"]>(async () => {}),
    rotulosDasMencoes: vi.fn<IngestDeGrupoDb["rotulosDasMencoes"]>(async (_o, m) => m),
    mensagemCitada: vi.fn<NonNullable<IngestDeGrupoDb["mensagemCitada"]>>(async () => citada),
  } satisfies IngestDeGrupoDb;
}

describe("idDaMensagemCitadaNoGrupo", () => {
  it("tira o id da mensagem do formato de grupo, com ou sem participante", () => {
    expect(idDaMensagemCitadaNoGrupo(MSG)).toBe(MSG);
    expect(idDaMensagemCitadaNoGrupo(`false_120363@g.us_${MSG}`)).toBe(MSG);
    expect(idDaMensagemCitadaNoGrupo(`true_120363@g.us_${MSG}_5491100000000@c.us`)).toBe(MSG);
    expect(idDaMensagemCitadaNoGrupo(`false_5491100000000@c.us_${MSG}`)).toBe(MSG);
  });
  it("id curto ou com caracteres de LIKE não procura nada", () => {
    expect(idDaMensagemCitadaNoGrupo("3EB0")).toBeNull();
    expect(idDaMensagemCitadaNoGrupo("3EB0A1B2C3D4E5F6%")).toBeNull();
    expect(idDaMensagemCitadaNoGrupo(null)).toBeNull();
    expect(idDaMensagemCitadaNoGrupo("")).toBeNull();
  });
});

describe("gravarMensagemDeGrupo com citação", () => {
  it("resolve a citada na conversa do grupo e grava o fio", async () => {
    const d = db();
    await gravarMensagemDeGrupo(d, entrada({ citacaoId: MSG }));
    expect(d.mensagemCitada).toHaveBeenCalledWith(ORG, "v", MSG);
    expect(d.inserirMensagem.mock.calls[0]![0]).toMatchObject({ reply_to_message_id: "msg-foto" });
  });
  it("citada que não está no banco: entra solta, sem a chave", async () => {
    const d = db(null);
    await gravarMensagemDeGrupo(d, entrada({ citacaoId: MSG }));
    expect(d.inserirMensagem.mock.calls[0]![0]).not.toHaveProperty("reply_to_message_id");
  });
  it("sem citação não consulta nada e a linha sai como antes", async () => {
    const d = db();
    await gravarMensagemDeGrupo(d, entrada());
    expect(d.mensagemCitada).not.toHaveBeenCalled();
    expect(d.inserirMensagem.mock.calls[0]![0]).not.toHaveProperty("reply_to_message_id");
  });
});

describe("criarIngestDeGrupoDb().mensagemCitada", () => {
  function admin(resposta: { data: unknown; error: unknown }) {
    const filtros: Array<[string, string, unknown]> = [];
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => (filtros.push(["eq", c, v]), q),
      like: (c: string, v: unknown) => (filtros.push(["like", c, v]), q),
      limit: () => q,
      maybeSingle: async () => resposta,
    };
    return { cliente: { from: () => q }, filtros };
  }
  it("procura pela organização, pela conversa e pelo id da mensagem", async () => {
    const a = admin({ data: { id: "msg-foto" }, error: null });
    await expect(criarIngestDeGrupoDb(a.cliente as never).mensagemCitada!(ORG, "v", MSG)).resolves.toBe("msg-foto");
    expect(a.filtros).toEqual([
      ["eq", "organization_id", ORG],
      ["eq", "conversation_id", "v"],
      ["like", "external_id", `%${MSG}%`],
    ]);
  });
  it("erro de leitura não derruba a mensagem: devolve nulo", async () => {
    const a = admin({ data: null, error: { message: "boom" } });
    await expect(criarIngestDeGrupoDb(a.cliente as never).mensagemCitada!(ORG, "v", MSG)).resolves.toBeNull();
  });
});
