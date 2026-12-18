/**
 * Semeia uma organização de QA isolada para a prova pela tela do catálogo web
 * (migration 9906) e a apaga com `--apagar`. Nada toca a organização real.
 *
 * Estoque: três unidades disponíveis (Hilux usada em pesos com 3 fotos, Amarok
 * 0 km em dólares com 1 foto, Etios usado sem foto e sem preço) e uma Cronos
 * señada, que NÃO pode aparecer na página. As fotos são imagens geradas aqui
 * (PNG), sobem para o bucket privado `catalog-photos` como a tela as sobe.
 *
 *   pnpm exec tsx --env-file=.env.local evidence/autoventa-catalogo-web/qa-sembrar.mts
 *   pnpm exec tsx --env-file=.env.local evidence/autoventa-catalogo-web/qa-sembrar.mts --apagar
 */
import { randomBytes, randomUUID } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const SLUG = "qa-autoventa-catalogo-web";
const GERENTE = "qa-web-gerente@autoventa.invalid";
const VENDEDOR = "qa-web-vendedor@autoventa.invalid";
const CREDS = "evidence/autoventa-catalogo-web/.qa-creds.json";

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
  for (const u of lista.users.filter((u) => u.email === GERENTE || u.email === VENDEDOR)) {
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

/** Uma "foto" de auto gerada no navegador: degradê, silhueta e o nome. */
async function fotos(rotulos: Array<{ texto: string; cor: string }>): Promise<Buffer[]> {
  // No contêiner da sessão o Chromium do sistema; numa máquina com o browser do Playwright, ele.
  const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const pagina = await navegador.newPage({ viewport: { width: 800, height: 600 } });
  const saida: Buffer[] = [];
  for (const r of rotulos) {
    await pagina.setContent(`<html><body style="margin:0;width:800px;height:600px;
      background:linear-gradient(160deg,${r.cor},#1f2937);display:flex;flex-direction:column;
      align-items:center;justify-content:center;font-family:sans-serif;color:white">
      <svg width="420" height="170" viewBox="0 0 420 170"><path d="M30 120 L60 70 Q80 45 130 42 L270 42 Q320 45 350 80
      L395 95 Q410 100 410 120 L410 135 L30 135 Z" fill="rgba(255,255,255,.85)"/>
      <circle cx="110" cy="138" r="26" fill="#111"/><circle cx="320" cy="138" r="26" fill="#111"/></svg>
      <p style="font-size:44px;font-weight:700;margin:24px 0 0">${r.texto}</p></body></html>`);
    saida.push(await pagina.screenshot({ type: "png" }));
  }
  await navegador.close();
  return saida;
}

async function sembrar() {
  await apagar();
  const senha = randomBytes(12).toString("base64url");
  const gerente = await usuario(GERENTE, senha, "Gerente QA");
  const vendedor = await usuario(VENDEDOR, senha, "Vendedor QA");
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
  ] as never);
  if (eMem) throw new Error(`membros: ${eMem.message}`);

  const unidades = [
    { codigo: "CRN-22", nome: "Fiat Cronos Drive 1.3", marca: "Fiat", preco_cents: 1_650_000_000, moeda: "ARS",
      fotos: [{ texto: "Cronos", cor: "#7c3aed" }],
      ficha: { condicion: "usado", modelo: "Cronos", version: "Drive 1.3", anio: 2022, kilometros: 41000, combustible: "nafta", transmision: "manual", color: "Rojo", estado: "senado" } },
    { codigo: "ETS-19", nome: "Toyota Etios XLS", marca: "Toyota", preco_cents: 0, moeda: "ARS",
      fotos: [],
      ficha: { condicion: "usado", modelo: "Etios", version: "XLS", anio: 2019, kilometros: 98000, combustible: "nafta", transmision: "manual", color: "Blanco", estado: "disponible" } },
    { codigo: "AMK-26", nome: "Volkswagen Amarok V6 Extreme", marca: "Volkswagen", preco_cents: 5_200_000, moeda: "USD",
      fotos: [{ texto: "Amarok 0 km", cor: "#0369a1" }],
      ficha: { condicion: "0km", modelo: "Amarok", version: "V6 Extreme", anio: 2026, kilometros: 0, combustible: "diesel", transmision: "automatica", color: "Gris Indio", estado: "disponible" } },
    { codigo: "HLX-21", nome: "Toyota Hilux SRV 2.8", marca: "Toyota", preco_cents: 4_500_000_000, moeda: "ARS",
      descricao: "Único dueño, service oficial al día. Cubiertas nuevas.",
      fotos: [{ texto: "Hilux · frente", cor: "#b91c1c" }, { texto: "Hilux · lateral", cor: "#c2410c" }, { texto: "Hilux · interior", cor: "#a16207" }],
      ficha: { condicion: "usado", modelo: "Hilux", version: "SRV 2.8 4x4", anio: 2021, kilometros: 62000, combustible: "diesel", transmision: "automatica", color: "Plata", estado: "disponible" } },
  ];
  const produtos: Record<string, string> = {};
  for (const u of unidades) {
    const { data: p, error: eP } = await admin
      .from("catalog_products")
      .insert({ organization_id: orgId, codigo: u.codigo, nome: u.nome, marca: u.marca, preco_cents: u.preco_cents, moeda: u.moeda, descricao: u.descricao ?? null } as never)
      .select("id")
      .single();
    if (eP || !p) throw new Error(`produto ${u.codigo}: ${eP?.message}`);
    const id = (p as { id: string }).id;
    const { error: eF } = await admin.from("catalog_vehicle_details").insert({ product_id: id, organization_id: orgId, ...u.ficha } as never);
    if (eF) throw new Error(`ficha ${u.codigo}: ${eF.message}`);
    const caminhos: string[] = [];
    for (const imagem of await fotos(u.fotos)) {
      const caminho = `${orgId}/${id}/${randomUUID()}.png`;
      const { error: eU } = await admin.storage.from("catalog-photos").upload(caminho, imagem, { contentType: "image/png" });
      if (eU) throw new Error(`foto ${u.codigo}: ${eU.message}`);
      caminhos.push(caminho);
    }
    if (caminhos.length) {
      const { error: eFt } = await admin.from("catalog_products").update({ fotos: caminhos } as never).eq("id", id);
      if (eFt) throw new Error(`fotos ${u.codigo}: ${eFt.message}`);
    }
    produtos[u.codigo] = id;
    // Uma ordem de "mais recentes" previsível: a última semeada é a mais nova.
    await new Promise((r) => setTimeout(r, 50));
  }
  writeFileSync(
    CREDS,
    JSON.stringify({ senha, gerente: GERENTE, vendedor: VENDEDOR, orgId, slug: SLUG, produtos }, null, 2),
    { mode: 0o600 },
  );
  console.info("QA semeada:", orgId);
}

if (process.argv.includes("--apagar")) await apagar();
else await sembrar();
