/**
 * Dos agencias inventadas para la prueba por pantalla del cotizador, solo en local.
 * Las dos tienen stock, un número de WhatsApp de mentira y el agente publicado con
 * el prompt y las capacidades con que nace una agencia nueva.
 *
 *   pnpm exec tsx --env-file=.env.local evidence/autoventa-cotizador/qa-sembrar.mts
 */
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

import { publishAgentVersion } from "@/lib/ai/agents/publish";
import { capacidadesPadraoDoOnboarding } from "@/lib/ai/agents/capacidades-padrao";
import { bufToBytea, encryptKey } from "@/lib/crypto/aes_gcm";
import { promptDeConcesionaria } from "@/lib/onboarding/prompt-de-concesionaria";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (new URL(url).hostname !== "127.0.0.1") throw new Error("Solo en local.");
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const CREDS = "evidence/autoventa-cotizador/.qa-creds.json";
const clave = randomBytes(12).toString("base64url");
const ahora = () => new Date().toISOString();

async function crear(tabela: string, fila: Record<string, unknown>): Promise<string> {
  const { data, error } = await admin.from(tabela).insert(fila as never).select("*").single();
  if (error || !data) throw new Error(`${tabela}: ${error?.message}`);
  return (data as { id: string }).id;
}
async function usuario(email: string, nombre: string): Promise<string> {
  const { data: lista } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const previo = lista.users.find((u) => u.email === email);
  if (previo) await admin.auth.admin.deleteUser(previo.id);
  const { data, error } = await admin.auth.admin.createUser({ email, password: clave, email_confirm: true, user_metadata: { full_name: nombre, locale: "es" } });
  if (error || !data.user) throw new Error(`usuario: ${error?.message}`);
  return data.user.id;
}

async function agencia(letra: "a" | "b", nombre: string) {
  const slug = `qa-cotizador-${letra}`;
  await admin.from("organizations").delete().eq("slug", slug);
  const administrador = await usuario(`qa-cotizador-admin-${letra}@autoventa.invalid`, "Administrador QA");
  const vendedor = await usuario(`qa-cotizador-vendedor-${letra}@autoventa.invalid`, "Vendedor QA");
  const orgId = await crear("organizations", {
    slug, display_name: nombre, legal_name: nombre, locale: "es", timezone: "America/Argentina/Buenos_Aires", currency: "ARS", country: "AR",
    created_by: administrador, onboarded_at: ahora(), settings: { llm: { provider: "deepseek", default_model: "deepseek-flash" } },
  });
  for (const [user_id, role] of [[administrador, "admin"], [vendedor, "agent"]]) {
    await crear("user_organizations", { user_id, organization_id: orgId, role, accepted_at: ahora() });
  }
  const unidades = [
    { codigo: "STR-1", marca: "Fiat", modelo: "Strada", version: "1.3 Fire Fly Volcano CD CVT", anio: 2026, kilometros: 0, condicion: "0km", categoria: "Pickup", precio: 50_000_000 },
    { codigo: "GOL-1", marca: "Volkswagen", modelo: "Gol Trend", version: "1.6 Highline", anio: 2019, kilometros: 72_000, condicion: "usado", categoria: "Hatchback", precio: 17_500_000 },
  ];
  for (const u of unidades) {
    const product_id = await crear("catalog_products", {
      organization_id: orgId, codigo: u.codigo, nome: `${u.marca} ${u.modelo} ${u.version} ${u.anio}`, marca: u.marca, categoria: u.categoria,
      preco_cents: u.precio * 100, moeda: "ARS", quantidade: 1,
    });
    const { error } = await admin.from("catalog_vehicle_details").insert({
      organization_id: orgId, product_id, condicion: u.condicion, modelo: u.modelo, version: u.version, anio: u.anio, kilometros: u.kilometros,
      combustible: "nafta", transmision: u.condicion === "0km" ? "automatica" : "manual", color: "Blanco", estado: "disponible",
    } as never);
    if (error) throw new Error(`ficha: ${error.message}`);
  }
  const sesion = `qa-cotizador-${letra}`;
  const token = randomBytes(24).toString("hex");
  const canalId = await crear("channel_sessions", {
    organization_id: orgId, provider: "waha", waha_session_name: sesion, status: "WORKING", webhook_secret_encrypted: "\\x00", webhook_path_token: token,
    warmup_started_at: "2026-01-01T00:00:00Z", warmup_completed_at: "2026-02-01T00:00:00Z", phone_number: letra === "a" ? "+5492990000001" : "+5492990000002",
  });
  // El recorrido puede correr de noche: la ventana de envío de este número queda abierta.
  const { error: eKnobs } = await admin.from("channel_knobs").upsert({
    organization_id: orgId, channel_session_id: canalId, window_start_hour: 0, window_end_hour: 24, atraso_notar_ms: 0, ms_por_caractere: 0, atraso_minimo_ms: 0, atraso_maximo_ms: 500, allow_sunday: true, number_activated_at: "2026-01-01T00:00:00Z",
  } as never, { onConflict: "organization_id,channel_session_id" });
  if (eKnobs) throw new Error(`ventana: ${eKnobs.message}`);
  // La clave del proveedor es ficticia: la verdadera la agrega el proxy del entorno de prueba.
  const c = encryptKey("sk-clave-ficticia-de-prueba");
  const credencial = await crear("ai_provider_credentials", {
    organization_id: orgId, provider: "deepseek", label: "DeepSeek", api_key_encrypted: bufToBytea(c.ciphertext), api_key_iv: bufToBytea(c.iv),
    api_key_tag: bufToBytea(c.tag), api_key_last4: c.last4, is_active: true, validated_at: ahora(), created_by: administrador,
  });
  const { data: embudo } = await admin.from("crm_pipelines").select("id").eq("organization_id", orgId).eq("slug", "ventas").single();
  const system_prompt = promptDeConcesionaria({ negocio: nombre, queVende: "la venta de autos 0km y usados", tono: "ecommerce_friendly", cotizaCuotas: true });
  const agente = await crear("ai_agents", { organization_id: orgId, name: "Asistente", system_prompt, kind: "mcp_agent", is_default: true, is_active: true, created_by: administrador });
  const version = await crear("ai_agent_versions", {
    organization_id: orgId, agent_id: agente, version_number: 1, system_prompt, provider: "deepseek", model: "deepseek-flash", credential_id: credencial,
    tool_ids: capacidadesPadraoDoOnboarding(), pipeline_ids: [(embudo as { id: string }).id], channel_session_id: canalId, status: "draft",
    inbound_debounce_ms: 1000, created_by: administrador,
  });
  const publicado = await publishAgentVersion(admin, { orgId, agentId: agente, versionId: version });
  console.info(nombre, orgId, JSON.stringify(publicado).slice(0, 300));
  return { orgId, sesion, token, admin: `qa-cotizador-admin-${letra}@autoventa.invalid`, vendedor: `qa-cotizador-vendedor-${letra}@autoventa.invalid` };
}

const a = await agencia("a", "Autos del Limay");
const b = await agencia("b", "Rodados Confluencia");
writeFileSync(CREDS, JSON.stringify({ clave, a, b }, null, 2), { mode: 0o600 });
