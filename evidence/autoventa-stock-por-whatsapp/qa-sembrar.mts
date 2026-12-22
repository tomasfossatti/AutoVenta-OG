/**
 * Semeia uma organização de QA isolada para a prova pela tela do grupo de
 * WhatsApp do estoque (etapa 3), e a apaga com `--apagar`.
 *
 * Grava o que a entrada de grupo (`lib/grupos/ingest.ts`) e o worker de mídia
 * deixam no banco depois que alguém manda fotos num grupo LIGADO: o contato e a
 * conversa do grupo, a linha de `channel_session_groups`, as mensagens com
 * `group_sender` e as fotos no bucket privado `whatsapp-media`. Ligar o grupo
 * pela tela de Conexões exige um WhatsApp de verdade (WAHA), e fica fora desta
 * prova: os dois grupos nascem DESLIGADOS e o recorrido os liga pelo banco,
 * como a rota de grupos faria, depois de mostrar a tela sem grupos.
 *
 *   - "Stock Autos del Valle": Hilux (3 fotos, texto na primeira), Gol (2 fotos,
 *     texto antes), e uma foto que o WhatsApp ainda não entregou ao Storage;
 *   - "Clientes VIP": uma foto de um cliente (não é estoque).
 *
 * O ponto "Ler as fotos de um veículo" já aponta para um modelo com visão: a
 * escolha pela tela foi provada na etapa 2.
 *
 *   pnpm exec tsx --env-file=.env.local evidence/autoventa-stock-por-whatsapp/qa-sembrar.mts
 *   pnpm exec tsx --env-file=.env.local evidence/autoventa-stock-por-whatsapp/qa-sembrar.mts --apagar
 */
import { randomBytes, randomUUID } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const SLUG = "qa-autoventa-stock-grupo";
const GERENTE = "qa-grupo-gerente@autoventa.invalid";
const VENDEDOR = "qa-grupo-vendedor@autoventa.invalid";
const PASTA = "evidence/autoventa-stock-por-whatsapp";
const CREDS = `${PASTA}/.qa-creds.json`;

async function limparBucket(bucket: string, orgId: string) {
  const { data: pastas } = await admin.storage.from(bucket).list(orgId, { limit: 100 });
  for (const pasta of pastas ?? []) {
    const { data: arquivos } = await admin.storage.from(bucket).list(`${orgId}/${pasta.name}`, { limit: 100 });
    const caminhos = (arquivos ?? []).map((a) => `${orgId}/${pasta.name}/${a.name}`);
    if (caminhos.length) await admin.storage.from(bucket).remove(caminhos);
  }
}

async function apagar() {
  const { data: org } = await admin.from("organizations").select("id").eq("slug", SLUG).maybeSingle();
  if (org) {
    await limparBucket("catalog-photos", org.id);
    await limparBucket("whatsapp-media", org.id);
    const { error } = await admin.from("organizations").delete().eq("id", org.id);
    if (error) throw new Error(`apagar org: ${error.message}`);
  }
  const { data: lista } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of lista.users.filter((u) => [GERENTE, VENDEDOR].includes(u.email ?? ""))) {
    await admin.auth.admin.deleteUser(u.id);
  }
  rmSync(CREDS, { force: true });
  rmSync(`${PASTA}/.receptor.json`, { force: true });
  console.info("QA apagada");
}

async function usuario(email: string, senha: string, nome: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { full_name: nome, locale: "es" },
  });
  if (error || !data.user) throw new Error(`criar ${email}: ${error?.message}`);
  return data.user.id;
}

/** Fotos como as que chegam ao grupo: o auto e um rótulo por cima. */
async function gerarFotos(rotulos: { texto: string; sub: string; cor: string }[]): Promise<Buffer[]> {
  const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const pagina = await navegador.newPage({ viewport: { width: 800, height: 600 } });
  const fotos: Buffer[] = [];
  for (const r of rotulos) {
    await pagina.setContent(`<html><body style="margin:0;width:800px;height:600px;
      background:linear-gradient(160deg,${r.cor},#0f172a);display:flex;flex-direction:column;
      align-items:center;justify-content:center;font-family:sans-serif;color:white">
      <svg width="420" height="170" viewBox="0 0 420 170"><path d="M30 120 L60 70 Q80 45 130 42 L270 42 Q320 45 350 80
      L395 95 Q410 100 410 120 L410 135 L30 135 Z" fill="rgba(255,255,255,.85)"/>
      <circle cx="110" cy="138" r="26" fill="#111"/><circle cx="320" cy="138" r="26" fill="#111"/></svg>
      <p style="font-size:44px;font-weight:700;margin:24px 0 0">${r.texto}</p>
      <p style="font-size:30px;margin:8px 0 0">${r.sub}</p></body></html>`);
    fotos.push(await pagina.screenshot({ type: "jpeg", quality: 85 }));
  }
  await navegador.close();
  return fotos;
}

async function inserir(tabela: string, fila: Record<string, unknown>): Promise<string> {
  const { data, error } = await admin.from(tabela).insert(fila as never).select("id").single();
  if (error || !data) throw new Error(`${tabela}: ${error?.message}`);
  return (data as { id: string }).id;
}

async function sembrar() {
  await apagar();
  const senha = randomBytes(12).toString("base64url");
  const gerente = await usuario(GERENTE, senha, "Gerente QA");
  const vendedor = await usuario(VENDEDOR, senha, "Vendedor QA");
  const orgId = await inserir("organizations", {
    slug: SLUG,
    display_name: "Autos del Valle",
    legal_name: "Autos del Valle SRL",
    locale: "es",
    timezone: "America/Argentina/Buenos_Aires",
    currency: "ARS",
    country: "AR",
    created_by: gerente,
    onboarded_at: new Date().toISOString(),
    settings: { llm: { provider: "openrouter", default_model: "deepseek/deepseek-chat" } },
  });
  const { error: eMem } = await admin.from("user_organizations").insert([
    { user_id: gerente, organization_id: orgId, role: "manager", accepted_at: new Date().toISOString() },
    { user_id: vendedor, organization_id: orgId, role: "agent", accepted_at: new Date().toISOString() },
  ] as never);
  if (eMem) throw new Error(`membros: ${eMem.message}`);
  const { error: eBind } = await admin.from("ai_purpose_bindings").insert({
    organization_id: orgId,
    purpose: "autoventa_ficha_desde_fotos",
    provider: "openrouter",
    model_id: "google/gemini-2.5-flash",
  } as never);
  if (eBind) throw new Error(`binding: ${eBind.message}`);

  const sessao = await inserir("channel_sessions", {
    organization_id: orgId,
    provider: "waha",
    waha_session_name: `qa-grupo-${orgId.slice(0, 8)}`,
    status: "WORKING",
    webhook_secret_encrypted: "\\x00",
  });

  const ahora = Date.now();
  const haceMin = (m: number) => new Date(ahora - m * 60_000).toISOString();

  async function grupo(chatId: string, nome: string) {
    const contato = await inserir("contacts", {
      organization_id: orgId,
      name: nome,
      display_name: nome,
      kind: "whatsapp_group",
      source: "whatsapp_group",
      source_metadata: { group_chat_id: chatId },
    });
    const conversa = await inserir("conversations", {
      organization_id: orgId,
      contact_id: contato,
      channel_session_id: sessao,
      channel: "whatsapp",
      status: "open",
      is_group: true,
      group_chat_id: chatId,
      service_started_at: haceMin(300),
    });
    const id = await inserir("channel_session_groups", {
      organization_id: orgId,
      channel_session_id: sessao,
      group_chat_id: chatId,
      subject: nome,
      enabled: false,
      contact_id: contato,
      conversation_id: conversa,
    });
    return { id, contato, conversa };
  }
  const stock = await grupo("120363000000777001@g.us", "Stock Autos del Valle");
  const vip = await grupo("120363000000777002@g.us", "Clientes VIP");

  const fotos = await gerarFotos([
    { texto: "Hilux SRV 4x4 · 2020", sub: "80.000 km · U$S 30.000", cor: "#475569" },
    { texto: "Hilux · lateral", sub: "Automática · Diesel", cor: "#334155" },
    { texto: "Hilux · interior", sub: "Cuero", cor: "#1e293b" },
    { texto: "Gol Trend · 2015", sub: "110.000 km", cor: "#7c2d12" },
    { texto: "Gol Trend · trasera", sub: "Nafta · Manual", cor: "#9a3412" },
    { texto: "Cliente · su auto", sub: "no es stock", cor: "#14532d" },
  ]);
  const CARLOS = { name: "Carlos (dueño)", phone: "+5493511111111", lid: null };

  async function mensagem(g: { contato: string; conversa: string }, m: {
    tipo: "image" | "text";
    texto?: string;
    minutos: number;
    foto?: Buffer;
    guardada?: boolean;
  }) {
    const id = randomUUID();
    let caminho: string | null = null;
    if (m.foto && m.guardada !== false) {
      caminho = `${orgId}/${g.conversa}/${id}.jpg`;
      const { error } = await admin.storage.from("whatsapp-media").upload(caminho, m.foto, { contentType: "image/jpeg" });
      if (error) throw new Error(`storage: ${error.message}`);
    }
    const { error } = await admin.from("messages").insert({
      id,
      organization_id: orgId,
      conversation_id: g.conversa,
      channel_session_id: sessao,
      contact_id: g.contato,
      external_id: `qa-${id}`,
      type: m.tipo,
      direction: "inbound",
      status: "delivered",
      body: m.texto ?? null,
      media_url: m.foto ? `https://waha.invalid/files/${id}.jpg` : null,
      media_mime: m.foto ? "image/jpeg" : null,
      media_storage_path: caminho,
      sent_via: "external_device",
      sent_at: haceMin(m.minutos),
      delivered_at: haceMin(m.minutos),
      metadata: { raw_type: m.tipo === "image" ? "image" : "chat", group_sender: CARLOS },
    } as never);
    if (error) throw new Error(`messages: ${error.message}`);
    return id;
  }

  const ids = {
    hilux: [
      await mensagem(stock, { tipo: "image", foto: fotos[0], minutos: 90, texto: "Hilux SRV 4x4 2020, 80 mil km, automática, diesel. U$S 30.000" }),
      await mensagem(stock, { tipo: "image", foto: fotos[1], minutos: 89.9 }),
      await mensagem(stock, { tipo: "image", foto: fotos[2], minutos: 89.8 }),
    ],
    charla: await mensagem(stock, { tipo: "text", texto: "Mañana les paso más unidades", minutos: 80 }),
    gol: [
      await mensagem(stock, { tipo: "text", texto: "Gol Trend 2015, 110 mil km. $ 9.800.000", minutos: 40 }),
      await mensagem(stock, { tipo: "image", foto: fotos[3], minutos: 39.5 }),
      await mensagem(stock, { tipo: "image", foto: fotos[4], minutos: 39.4 }),
    ],
    llegando: await mensagem(stock, { tipo: "image", foto: fotos[0], minutos: 5, guardada: false, texto: "Cronos 2022 (ya mando las fotos)" }),
    vip: await mensagem(vip, { tipo: "image", foto: fotos[5], minutos: 20 }),
  };

  writeFileSync(
    CREDS,
    JSON.stringify({ senha, gerente: GERENTE, vendedor: VENDEDOR, orgId, slug: SLUG, grupos: { stock: stock.id, vip: vip.id }, ids }, null, 2),
    { mode: 0o600 },
  );
  console.info("QA semeada:", orgId);
}

if (process.argv.includes("--apagar")) await apagar();
else await sembrar();
