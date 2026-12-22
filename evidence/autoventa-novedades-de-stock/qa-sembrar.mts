/**
 * Semeia uma organização de QA isolada para a prova pela tela das novidades do
 * grupo do estoque (etapa 4), e a apaga com `--apagar`.
 *
 * O estado é o de uma agência que já usa as etapas 1 a 3: o grupo "Stock Autos
 * del Valle" ligado e escolhido, o catálogo web ligado, e três unidades com
 * ficha. A Hilux foi carregada a partir das fotos do grupo (as três fotos estão
 * marcadas `cargada` com a unidade). Depois, no grupo, chegaram:
 *
 *   - "Buen día gente…": conversa, não é novidade;
 *   - "vendida", RESPONDENDO à segunda foto da Hilux (o `reply_to_message_id`
 *     que a entrada de grupo grava desde a 42623b5f);
 *   - "El Gol baja a $ 9.200.000": sem resposta, a unidade sai do nome;
 *   - "Se cayó la reserva de la Cronos": a Cronos estava reservada;
 *   - "Vendida la Amarok": não há Amarok, nenhuma unidade é proposta;
 *   - um lote novo (Ranger, 2 fotos e o texto): segue na lista de fotos.
 *
 *   pnpm exec tsx --env-file=.env.local evidence/autoventa-novedades-de-stock/qa-sembrar.mts
 *   pnpm exec tsx --env-file=.env.local evidence/autoventa-novedades-de-stock/qa-sembrar.mts --apagar
 */
import { randomBytes, randomUUID } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const SLUG = "qa-autoventa-novedades";
const GERENTE = "qa-novedades-gerente@autoventa.invalid";
const VENDEDOR = "qa-novedades-vendedor@autoventa.invalid";
const PASTA = "evidence/autoventa-novedades-de-stock";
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
    await limparBucket("whatsapp-media", org.id);
    const { error } = await admin.from("organizations").delete().eq("id", org.id);
    if (error) throw new Error(`apagar org: ${error.message}`);
  }
  const { data: lista } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of lista.users.filter((u) => [GERENTE, VENDEDOR].includes(u.email ?? ""))) {
    await admin.auth.admin.deleteUser(u.id);
  }
  rmSync(CREDS, { force: true });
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
  const { error: eWeb } = await admin
    .from("autoventa_catalogo_web")
    .insert({ organization_id: orgId, habilitado: true, whatsapp: "5493511111111", mostrar_precio: true } as never);
  if (eWeb) throw new Error(`catalogo web: ${eWeb.message}`);

  // As unidades, como a etapa 2 (ou a tela de Catálogo) as deixa.
  async function unidade(u: {
    codigo: string;
    nome: string;
    marca: string;
    preco_cents: number;
    moeda: "ARS" | "USD";
    modelo: string;
    version: string | null;
    anio: number;
    estado: string;
  }) {
    const id = await inserir("catalog_products", {
      organization_id: orgId,
      codigo: u.codigo,
      nome: u.nome,
      marca: u.marca,
      preco_cents: u.preco_cents,
      moeda: u.moeda,
      controla_estoque: false,
      ativo: true,
    });
    const { error } = await admin.from("catalog_vehicle_details").insert({
      product_id: id,
      organization_id: orgId,
      condicion: "usado",
      modelo: u.modelo,
      version: u.version,
      anio: u.anio,
      estado: u.estado,
    } as never);
    if (error) throw new Error(`ficha: ${error.message}`);
    return id;
  }
  const unidades = {
    hilux: await unidade({ codigo: "HILUX-2020", nome: "Toyota Hilux SRV 4x4 2020", marca: "Toyota", preco_cents: 3_000_000, moeda: "USD", modelo: "Hilux", version: "SRV 4x4", anio: 2020, estado: "disponible" }),
    gol: await unidade({ codigo: "GOL-2015", nome: "Volkswagen Gol Trend 2015", marca: "Volkswagen", preco_cents: 980_000_000, moeda: "ARS", modelo: "Gol", version: "Trend", anio: 2015, estado: "disponible" }),
    cronos: await unidade({ codigo: "CRONOS-2022", nome: "Fiat Cronos Drive 2022", marca: "Fiat", preco_cents: 2_100_000_000, moeda: "ARS", modelo: "Cronos", version: "Drive", anio: 2022, estado: "reservado" }),
  };

  const sessao = await inserir("channel_sessions", {
    organization_id: orgId,
    provider: "waha",
    waha_session_name: `qa-nov-${orgId.slice(0, 8)}`,
    status: "WORKING",
    webhook_secret_encrypted: "\\x00",
  });
  const ahora = Date.now();
  const haceMin = (m: number) => new Date(ahora - m * 60_000).toISOString();
  const chatId = "120363000000888001@g.us";
  const contato = await inserir("contacts", {
    organization_id: orgId,
    name: "Stock Autos del Valle",
    display_name: "Stock Autos del Valle",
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
  const grupo = await inserir("channel_session_groups", {
    organization_id: orgId,
    channel_session_id: sessao,
    group_chat_id: chatId,
    subject: "Stock Autos del Valle",
    enabled: true,
    contact_id: contato,
    conversation_id: conversa,
  });
  const { error: eGrupo } = await admin
    .from("autoventa_grupo_de_stock")
    .insert({ organization_id: orgId, channel_session_group_id: grupo, updated_by_user_id: gerente } as never);
  if (eGrupo) throw new Error(`grupo do estoque: ${eGrupo.message}`);

  const fotos = await gerarFotos([
    { texto: "Hilux SRV 4x4 · 2020", sub: "80.000 km · U$S 30.000", cor: "#475569" },
    { texto: "Hilux · lateral", sub: "Automática · Diesel", cor: "#334155" },
    { texto: "Hilux · interior", sub: "Cuero", cor: "#1e293b" },
    { texto: "Ranger XLT · 2019", sub: "95.000 km", cor: "#1e3a8a" },
    { texto: "Ranger · trasera", sub: "Diesel · Manual", cor: "#1e40af" },
  ]);
  const CARLOS = { name: "Carlos (dueño)", phone: "+5493511111111", lid: null };
  const LUCIA = { name: "Lucía (ventas)", phone: "+5493512222222", lid: null };

  async function mensagem(m: {
    tipo: "image" | "text";
    texto?: string;
    minutos: number;
    foto?: Buffer;
    quem?: typeof CARLOS;
    respondeA?: string;
  }) {
    const id = randomUUID();
    let caminho: string | null = null;
    if (m.foto) {
      caminho = `${orgId}/${conversa}/${id}.jpg`;
      const { error } = await admin.storage.from("whatsapp-media").upload(caminho, m.foto, { contentType: "image/jpeg" });
      if (error) throw new Error(`storage: ${error.message}`);
    }
    const { error } = await admin.from("messages").insert({
      id,
      organization_id: orgId,
      conversation_id: conversa,
      channel_session_id: sessao,
      contact_id: contato,
      external_id: `false_${chatId}_QA${id.replace(/-/g, "").toUpperCase()}`,
      type: m.tipo,
      direction: "inbound",
      status: "delivered",
      body: m.texto ?? null,
      media_url: m.foto ? `https://waha.invalid/files/${id}.jpg` : null,
      media_mime: m.foto ? "image/jpeg" : null,
      media_storage_path: caminho,
      reply_to_message_id: m.respondeA ?? null,
      sent_via: "external_device",
      sent_at: haceMin(m.minutos),
      delivered_at: haceMin(m.minutos),
      metadata: { raw_type: m.tipo === "image" ? "image" : "chat", group_sender: m.quem ?? CARLOS },
    } as never);
    if (error) throw new Error(`messages: ${error.message}`);
    return id;
  }

  const hilux = [
    await mensagem({ tipo: "image", foto: fotos[0], minutos: 600, texto: "Hilux SRV 4x4 2020, 80 mil km, automática, diesel. U$S 30.000" }),
    await mensagem({ tipo: "image", foto: fotos[1], minutos: 599.9 }),
    await mensagem({ tipo: "image", foto: fotos[2], minutos: 599.8 }),
  ];
  const { error: eUsadas } = await admin.from("autoventa_fotos_de_stock_usadas").insert(
    hilux.map((id) => ({ message_id: id, organization_id: orgId, destino: "cargada", product_id: unidades.hilux, decided_by_user_id: gerente })) as never,
  );
  if (eUsadas) throw new Error(`usadas: ${eUsadas.message}`);

  const ids = {
    hilux,
    charla: await mensagem({ tipo: "text", texto: "Buen día gente, hoy abrimos a las 10", minutos: 120 }),
    vendida: await mensagem({ tipo: "text", texto: "vendida", minutos: 60, quem: LUCIA, respondeA: hilux[1] }),
    gol: await mensagem({ tipo: "text", texto: "El Gol baja a $ 9.200.000", minutos: 50 }),
    cronos: await mensagem({ tipo: "text", texto: "Se cayó la reserva de la Cronos", minutos: 40, quem: LUCIA }),
    amarok: await mensagem({ tipo: "text", texto: "Vendida la Amarok", minutos: 30 }),
    ranger: [
      await mensagem({ tipo: "image", foto: fotos[3], minutos: 10, texto: "Ranger XLT 2019, 95 mil km. U$S 26.000" }),
      await mensagem({ tipo: "image", foto: fotos[4], minutos: 9.9 }),
    ],
  };

  writeFileSync(CREDS, JSON.stringify({ senha, gerente: GERENTE, vendedor: VENDEDOR, orgId, slug: SLUG, unidades, ids }, null, 2), {
    mode: 0o600,
  });
  console.info("QA semeada:", orgId);
}

if (process.argv.includes("--apagar")) await apagar();
else await sembrar();
