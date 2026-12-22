/**
 * Semeia uma organização de QA isolada para a prova pela tela da carga de
 * unidade pelas fotos, e a apaga com `--apagar`. Nada toca a organização real.
 *
 * A organização nasce com o modelo barato do stack (DeepSeek, que NÃO lê fotos)
 * como padrão, que é o estado de uma agência que ainda não escolheu um modelo
 * com visão. As três "fotos" do auto são geradas aqui, como JPG, e ficam em
 * `.fotos/` para o recorrido subi-las pela tela.
 *
 *   pnpm exec tsx --env-file=.env.local evidence/autoventa-carga-desde-fotos/qa-sembrar.mts
 *   pnpm exec tsx --env-file=.env.local evidence/autoventa-carga-desde-fotos/qa-sembrar.mts --apagar
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const SLUG = "qa-autoventa-carga-fotos";
const GERENTE = "qa-fotos-gerente@autoventa.invalid";
const VENDEDOR = "qa-fotos-vendedor@autoventa.invalid";
const DUENO = "qa-fotos-dueno@autoventa.invalid";
const PASTA = "evidence/autoventa-carga-desde-fotos";
const CREDS = `${PASTA}/.qa-creds.json`;
const FOTOS = `${PASTA}/.fotos`;

async function apagar() {
  const { data: org } = await admin.from("organizations").select("id").eq("slug", SLUG).maybeSingle();
  if (org) {
    const { data: objetos } = await admin.storage.from("catalog-photos").list(org.id, { limit: 100 });
    for (const pasta of objetos ?? []) {
      const { data: arquivos } = await admin.storage.from("catalog-photos").list(`${org.id}/${pasta.name}`);
      const caminhos = (arquivos ?? []).map((a) => `${org.id}/${pasta.name}/${a.name}`);
      if (caminhos.length) await admin.storage.from("catalog-photos").remove(caminhos);
    }
    const { error } = await admin.from("organizations").delete().eq("id", org.id);
    if (error) throw new Error(`apagar org: ${error.message}`);
  }
  const { data: lista } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of lista.users.filter((u) => [GERENTE, VENDEDOR, DUENO].includes(u.email ?? ""))) {
    await admin.auth.admin.deleteUser(u.id);
  }
  rmSync(CREDS, { force: true });
  rmSync(FOTOS, { recursive: true, force: true });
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

/** Fotos de aviso como as que llegan al grupo: el auto y el texto encima. */
async function gerarFotos(): Promise<string[]> {
  mkdirSync(FOTOS, { recursive: true });
  const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const pagina = await navegador.newPage({ viewport: { width: 800, height: 600 } });
  const rotulos = [
    { texto: "Hilux SRV 4x4 · 2020", sub: "80.000 km · U$S 30.000", cor: "#475569" },
    { texto: "Hilux · lateral", sub: "Automática · Diesel", cor: "#334155" },
    { texto: "Hilux · interior", sub: "Cuero", cor: "#1e293b" },
  ];
  const caminhos: string[] = [];
  for (const [i, r] of rotulos.entries()) {
    await pagina.setContent(`<html><body style="margin:0;width:800px;height:600px;
      background:linear-gradient(160deg,${r.cor},#0f172a);display:flex;flex-direction:column;
      align-items:center;justify-content:center;font-family:sans-serif;color:white">
      <svg width="420" height="170" viewBox="0 0 420 170"><path d="M30 120 L60 70 Q80 45 130 42 L270 42 Q320 45 350 80
      L395 95 Q410 100 410 120 L410 135 L30 135 Z" fill="rgba(255,255,255,.85)"/>
      <circle cx="110" cy="138" r="26" fill="#111"/><circle cx="320" cy="138" r="26" fill="#111"/></svg>
      <p style="font-size:44px;font-weight:700;margin:24px 0 0">${r.texto}</p>
      <p style="font-size:30px;margin:8px 0 0">${r.sub}</p></body></html>`);
    const caminho = `${FOTOS}/hilux-${i + 1}.jpg`;
    writeFileSync(caminho, await pagina.screenshot({ type: "jpeg", quality: 85 }));
    caminhos.push(caminho);
  }
  await navegador.close();
  return caminhos;
}

async function sembrar() {
  await apagar();
  const senha = randomBytes(12).toString("base64url");
  const gerente = await usuario(GERENTE, senha, "Gerente QA");
  const vendedor = await usuario(VENDEDOR, senha, "Vendedor QA");
  // El dueño (admin): es quien elige los modelos en IA › Proveedores.
  const dueno = await usuario(DUENO, senha, "Dueño QA");
  const { data: org, error: eOrg } = await admin
    .from("organizations")
    .insert({
      slug: SLUG,
      display_name: "Autos del Valle",
      legal_name: "Autos del Valle SRL",
      locale: "es",
      timezone: "America/Argentina/Buenos_Aires",
      currency: "ARS",
      country: "AR",
      created_by: gerente,
      // DeepSeek, el modelo barato del stack, que no lee fotos. Por OpenRouter y
      // con la clave de la instalación (OPENROUTER_API_KEY), porque el seam
      // resuelve la clave del modelo por defecto antes que la del punto: una
      // agencia real tiene esa clave, o el agente tampoco atendería.
      settings: { llm: { provider: "openrouter", default_model: "deepseek/deepseek-chat" } },
    } as never)
    .select("id")
    .single();
  if (eOrg || !org) throw new Error(`org: ${eOrg?.message}`);
  const orgId = (org as { id: string }).id;
  const { error: eOn } = await admin.from("organizations").update({ onboarded_at: new Date().toISOString() } as never).eq("id", orgId);
  if (eOn) throw new Error(`onboarded_at: ${eOn.message}`);
  const { error: eMem } = await admin.from("user_organizations").insert([
    { user_id: gerente, organization_id: orgId, role: "manager", accepted_at: new Date().toISOString() },
    { user_id: vendedor, organization_id: orgId, role: "agent", accepted_at: new Date().toISOString() },
    { user_id: dueno, organization_id: orgId, role: "admin", accepted_at: new Date().toISOString() },
  ] as never);
  if (eMem) throw new Error(`membros: ${eMem.message}`);
  const fotos = await gerarFotos();
  writeFileSync(CREDS, JSON.stringify({ senha, gerente: GERENTE, vendedor: VENDEDOR, dueno: DUENO, orgId, slug: SLUG, fotos }, null, 2), {
    mode: 0o600,
  });
  console.info("QA semeada:", orgId);
}

if (process.argv.includes("--apagar")) await apagar();
else await sembrar();
