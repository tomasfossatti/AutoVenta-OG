/**
 * La precalificación de punta a punta: la herramienta del agente y la carga del
 * resultado. Se doblan la base (dos agencias), el envío y la actividad.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TITULO_DE_PRECALIFICACION } from "@/lib/autoventa/avisos-de-financiacion";
import { textoDeConsentimiento } from "@/lib/autoventa/precalificacion/consentimiento";
import { RESULTADOS, mensajeDelResultado } from "@/lib/autoventa/precalificacion/resultado";
import { detectarPromessaDeRetornoDoAssistente } from "@/lib/agent-engine/guardrails/retorno-do-assistente";
import { evaluarCuotas } from "@/lib/autoventa/cuotas-cotizadas";
import { somDoAviso } from "@/lib/notifications/sons-da-org";
import { bancoDeDuasEmpresas } from "@/tests/helpers/postgrest-de-duas-empresas";

const enviar = vi.hoisted(() => vi.fn());
const auditar = vi.hoisted(() => vi.fn(async (_e: unknown) => undefined));
vi.mock("@/lib/audit", () => ({ audit: auditar }));
vi.mock("@/lib/leads/activity-emitter", () => ({ emitLeadActivity: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/app/api/v1/messages/_handler", () => ({ sendMessageHandler: enviar }));

const { autoventaPrecalificar } = await import("@/lib/mcp/tools/autoventa");
const { aplicarCambio } = await import("@/lib/autoventa/precalificacion/resolver");

const LEAD = "11111111-1111-4111-8111-111111111111";
const LEAD_AJENO = "22222222-2222-4222-8222-222222222222";
const TEXTO = textoDeConsentimiento("Autos Prueba");
const hace = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString();

type Linha = Record<string, unknown>;
const mensaje = (id: string, direction: string, body: string, minutos: number, extra: Linha = {}): Linha => ({
  id, organization_id: "org-a", contact_id: "contacto-1", conversation_id: "conv-1", direction, body, status: "delivered", created_at: hace(minutos), ...extra,
});
const RESPONDIDO = [mensaje("m1", "outbound", TEXTO, 10), mensaje("m2", "inbound", "ACEPTO 30.123.456", 5)];

function montar(o: { mensajes?: Linha[]; previas?: Linha[]; cotizada?: string } = {}) {
  const banco = bancoDeDuasEmpresas({
    organizations: [{ id: "org-a", display_name: "Autos Prueba", timezone: null }],
    contacts: [{ id: "contacto-1", organization_id: "org-a", is_personal: false }],
    crm_leads: [
      { id: LEAD, organization_id: "org-a", contact_id: "contacto-1" },
      { id: LEAD_AJENO, organization_id: "org-b", contact_id: "contacto-1" },
    ],
    autoventa_cotizaciones: [
      { id: "cot-1", organization_id: "org-a", lead_id: LEAD, fuente: "simulado", unidad: "Fiat Strada 0 km", monto_cents: 2_000_000_000, cuotas: [{ plazo: 12, cuotas_cents: [1] }], created_at: o.cotizada ?? hace(20) },
    ],
    messages: o.mensajes ?? [],
    autoventa_precalificaciones: o.previas ?? [],
    agent_inbox_items: [],
  });
  const ctx = {
    organizationId: "org-a", contatoDoTurno: "contacto-1", role: "agent", actor: { type: "ai_agent", id: "run-1" }, apiTokenId: "tok", requestId: "req", supabase: banco.cliente,
  } as unknown as Parameters<typeof autoventaPrecalificar.handler>[1];
  const pedir = (lead_id = LEAD) => autoventaPrecalificar.handler({ lead_id }, ctx) as Promise<Record<string, unknown>>;
  const cambiar = (cambio: Parameters<typeof aplicarCambio>[1]["cambio"], extra: { organizationId?: string } = {}) =>
    aplicarCambio(banco.cliente as never, {
      organizationId: "org-a", leadId: LEAD, contactId: "contacto-1", precalificacionId: "p1", cambio, actor: { type: "user", id: "vendedor" }, requestId: "req", ...extra,
    });
  return { banco, pedir, cambiar };
}

const abierta = (extra: Linha = {}): Linha => ({
  id: "p1", organization_id: "org-a", lead_id: LEAD, estado: "pendiente", resultado: null, conversation_id: "conv-1", cotizacion_id: "cot-1", resultado_message_id: null, created_at: hace(3), ...extra,
});

beforeEach(() => {
  vi.stubEnv("AUTOVENTA_COTIZADOR", "simulado");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  enviar.mockReset().mockResolvedValue({ id: "salida-1", status: "sent" });
  auditar.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("autoventa_precalificar", () => {
  it("primero devuelve el texto fijo del consentimiento y no crea nada", async () => {
    const { banco, pedir } = montar({ mensajes: [mensaje("m0", "inbound", "me lo aprueban? dni 30123456 acepto", 1)] });
    expect(await pedir()).toMatchObject({ pedida: false, mensaje: TEXTO });
    expect(banco.linhas("autoventa_precalificaciones")).toEqual([]);
  });

  it("con la autorización y el DNI crea el pedido y avisa, sin copiar el DNI a ningún lado", async () => {
    const { banco, pedir } = montar({ mensajes: RESPONDIDO });
    const r = await pedir();
    expect(r.pedida).toBe(true);
    expect(banco.linhas("autoventa_precalificaciones")[0]).toMatchObject({
      organization_id: "org-a", lead_id: LEAD, cotizacion_id: "cot-1", conversation_id: "conv-1", dni_message_id: "m2", consentimiento_message_id: "m2", consentimiento_texto: TEXTO,
    });
    const [aviso] = banco.linhas("agent_inbox_items");
    expect(aviso).toMatchObject({ title: TITULO_DE_PRECALIFICACION, ref_kind: "lead", ref_id: LEAD });
    expect(somDoAviso(aviso as never)).toBe("pessoa");
    const fuera = JSON.stringify([r, aviso, banco.linhas("autoventa_precalificaciones"), auditar.mock.calls]);
    expect(fuera).not.toMatch(/30\.?123\.?456/);
  });

  it("una respuesta en otra conversación no autoriza", async () => {
    const { banco, pedir } = montar({ mensajes: [RESPONDIDO[0]!, { ...RESPONDIDO[1]!, conversation_id: "conv-2" }] });
    expect((await pedir()).pedida).toBe(false);
    expect(banco.linhas("autoventa_precalificaciones")).toEqual([]);
  });

  it("si el texto no le llegó, no vale la respuesta", async () => {
    const { pedir } = montar({ mensajes: [{ ...RESPONDIDO[0]!, status: "failed" }, RESPONDIDO[1]!] });
    expect(await pedir()).toMatchObject({ pedida: false, mensaje: TEXTO });
  });

  it("un consentimiento ya usado no sirve para otro pedido", async () => {
    const { pedir } = montar({ mensajes: RESPONDIDO, previas: [abierta({ estado: "cancelada", created_at: hace(3) })] });
    expect(await pedir()).toMatchObject({ pedida: false, mensaje: TEXTO });
  });

  it("si no autoriza, no insiste", async () => {
    const { pedir } = montar({ mensajes: [RESPONDIDO[0]!, mensaje("m2", "inbound", "no acepto", 5)] });
    const r = await pedir();
    expect(r).toMatchObject({ pedida: false, motivo: "no_autorizo" });
    expect(r).not.toHaveProperty("mensaje");
  });

  it.each([
    ["pendiente", null, { pedida: true }],
    ["resuelta", "requiere_analisis", { pedida: true }],
    ["resuelta", "no_aprobada", { pedida: false, motivo: "la_sigue_un_vendedor" }],
  ])("con una previa %s/%s no abre otra", async (estado, resultado, esperado) => {
    const { banco, pedir } = montar({ mensajes: RESPONDIDO, previas: [abierta({ estado, resultado })] });
    const r = await pedir();
    expect(r).toMatchObject(esperado);
    expect(JSON.stringify(r)).not.toMatch(/no aprobad|rechazad/i);
    expect(banco.contar("autoventa_precalificaciones")).toBe(1);
  });

  it("sin cotización vigente pide cotizar; apagado o con un negocio ajeno no escribe", async () => {
    expect(await montar({ mensajes: RESPONDIDO, cotizada: hace(60 * 72) }).pedir()).toMatchObject({ motivo: "sin_cotizacion" });
    const { banco, pedir } = montar({ mensajes: RESPONDIDO });
    expect(await pedir(LEAD_AJENO)).toMatchObject({ permitido: false });
    vi.stubEnv("AUTOVENTA_COTIZADOR", "");
    expect(await pedir()).toMatchObject({ pedida: false, motivo: "apagada" });
    expect(banco.linhas("autoventa_precalificaciones")).toEqual([]);
  });
});

describe("cargar el resultado", () => {
  it("guarda, le manda la plantilla al cliente y cierra el aviso", async () => {
    const { banco, pedir, cambiar } = montar({ mensajes: RESPONDIDO });
    await pedir();
    const id = banco.linhas("autoventa_precalificaciones")[0]!.id;
    // El doble no aplica los DEFAULT de la tabla.
    await banco.cliente.from("autoventa_precalificaciones").update({ id: "p1", estado: "pendiente", resultado: null }).eq("id", id);
    expect(await cambiar({ accion: "resolver", resultado: "pre_aprobada" })).toEqual({ ok: true, envio: "enviado" });
    expect(enviar.mock.calls[0]![2]).toEqual({ conversation_id: "conv-1", type: "text", body: mensajeDelResultado("pre_aprobada", "Fiat Strada 0 km") });
    expect(banco.linhas("autoventa_precalificaciones")[0]).toMatchObject({ estado: "resuelta", resultado: "pre_aprobada", resuelta_por: "vendedor", resultado_message_id: "salida-1" });
    expect(banco.linhas("agent_inbox_items")[0]).toMatchObject({ status: "resolved" });
  });

  it("no aprobada nunca le manda nada al cliente, tampoco al reenviar", async () => {
    const { cambiar } = montar({ previas: [abierta()] });
    expect(await cambiar({ accion: "resolver", resultado: "no_aprobada" })).toEqual({ ok: true, envio: "sin_mensaje" });
    expect(await cambiar({ accion: "reenviar" })).toEqual({ ok: false, codigo: "nada_que_reenviar" });
    expect(enviar).not.toHaveBeenCalled();
  });

  it("si el mensaje falla el resultado queda y se puede reenviar; si salió, no se manda dos veces", async () => {
    const { banco, cambiar } = montar({ previas: [abierta()] });
    enviar.mockRejectedValueOnce(new Error("canal caído"));
    expect(await cambiar({ accion: "resolver", resultado: "requiere_garante" })).toEqual({ ok: true, envio: "fallo" });
    expect(banco.linhas("autoventa_precalificaciones")[0]).toMatchObject({ resultado: "requiere_garante", resultado_message_id: null });
    expect(await cambiar({ accion: "reenviar" })).toEqual({ ok: true, envio: "enviado" });
    await banco.cliente.from("messages").insert({ id: "salida-1", organization_id: "org-a", status: "sent" });
    expect(await cambiar({ accion: "reenviar" })).toEqual({ ok: false, codigo: "nada_que_reenviar" });
    expect(enviar).toHaveBeenCalledTimes(2);
  });

  it("de un resultado intermedio se pasa al final; una cerrada no cambia", async () => {
    const { cambiar } = montar({ previas: [abierta({ estado: "resuelta", resultado: "requiere_analisis" })] });
    expect((await cambiar({ accion: "resolver", resultado: "requiere_analisis" })).ok).toBe(false);
    expect((await cambiar({ accion: "resolver", resultado: "pre_aprobada" })).ok).toBe(true);
    expect(await cambiar({ accion: "resolver", resultado: "no_aprobada" })).toEqual({ ok: false, codigo: "ya_cerrada" });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("otra agencia no la encuentra; cancelar no manda nada", async () => {
    const { cambiar } = montar({ previas: [abierta()] });
    expect(await cambiar({ accion: "cancelar" }, { organizationId: "org-b" })).toEqual({ ok: false, codigo: "no_encontrada" });
    expect(await cambiar({ accion: "cancelar" })).toEqual({ ok: true, envio: "sin_mensaje" });
    expect(enviar).not.toHaveBeenCalled();
  });
});

describe("los textos fijos", () => {
  it("los del agente pasan los controles del envío", async () => {
    const textos = [TEXTO];
    for (const r of [[], ["hola"], ["acepto"], ["30123456"], ["acepto 30123456 o 31222333"], ["acepto 30123456"]]) {
      const { pedir } = montar({ mensajes: [mensaje("m1", "outbound", TEXTO, 10), ...r.map((b, i) => mensaje(`r${i}`, "inbound", b, 5))] });
      textos.push(String((await pedir()).mensaje));
    }
    expect(new Set(textos).size).toBe(6);
    for (const texto of textos) {
      expect(detectarPromessaDeRetornoDoAssistente(texto), texto).toBe(false);
      expect(evaluarCuotas(texto, { cotizaciones: [], otrosMontos: new Set(), delCliente: new Set() }).pass, texto).toBe(true);
    }
  });

  it("ningún mensaje al cliente habla de rechazo, deudas ni motivos", () => {
    for (const r of RESULTADOS) expect(mensajeDelResultado(r, "Fiat Strada") ?? "").not.toMatch(/rechaz|no (?:sos|te) |deuda|veraz|mora|apto/i);
    expect(mensajeDelResultado("no_aprobada", "Fiat Strada")).toBeNull();
  });
});
