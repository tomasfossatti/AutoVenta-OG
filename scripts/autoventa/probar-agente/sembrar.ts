/**
 * Crea (o pone al día) la agencia de prueba contra la que corren las pruebas
 * del agente (fork AutoVenta, F2). Solo en local.
 *
 *   pnpm autoventa:probar-agente:sembrar
 *
 * La agencia queda aislada en su propia organización, con el stock de
 * `tests/autoventa-agente/stock.json`, la visita con horarios de 9 a 19 todos
 * los días y un agente en borrador. La configuración del agente (modelo,
 * herramientas, clave del proveedor) se copia de una agencia local que ya
 * funcione: `AUTOVENTA_PRUEBAS_COPIAR_DE=<slug>`, por defecto `deskcomm-local`.
 */
import { createHash, randomBytes } from "node:crypto";
import * as fs from "node:fs";

import { clienteLocal, ESTADO, exigir, leerStock, promptDeLaRama, SLUG, type Estado } from "./comun";

const DIAS = [0, 1, 2, 3, 4, 5, 6];

async function main() {
  const env = process.env;
  const db = clienteLocal();
  const origenSlug = env.AUTOVENTA_PRUEBAS_COPIAR_DE ?? "deskcomm-local";

  const origen = exigir(
    await db.from("organizations").select("id, created_by, settings").eq("slug", origenSlug).maybeSingle(),
    `No está la organización "${origenSlug}" de donde copiar el agente`,
  );
  const usuario = exigir(
    await db.from("user_organizations").select("user_id").eq("organization_id", origen.id).eq("role", "admin").is("revoked_at", null).limit(1).maybeSingle(),
    "La organización de origen no tiene administrador",
  ).user_id as string;
  const agenteOrigen = exigir(
    await db.from("ai_agents").select("id").eq("organization_id", origen.id).eq("is_default", true).maybeSingle(),
    "La organización de origen no tiene agente",
  );
  const versionOrigen = exigir(
    await db.from("ai_agent_versions").select("*").eq("agent_id", agenteOrigen.id).order("version_number", { ascending: false }).limit(1).maybeSingle(),
    "El agente de origen no tiene versiones",
  );

  // Organización, con quien la administra.
  const existente = await db.from("organizations").select("id").eq("slug", SLUG).maybeSingle();
  const org = existente.data ?? exigir(
    await db.from("organizations").insert({
      slug: SLUG,
      legal_name: "Automotores Prueba (QA del agente)",
      display_name: "Automotores Prueba",
      timezone: "America/Argentina/Buenos_Aires",
      locale: "es",
      currency: "ARS",
      country: "AR",
      created_by: usuario,
    }).select("id").single(),
    "crear la organización",
  );
  const orgId = org.id as string;
  const conOrg = await db.from("organizations").select("settings").eq("id", orgId).single();
  exigir(
    await db.from("organizations").update({ settings: { ...(conOrg.data?.settings as object), llm: (origen.settings as { llm?: unknown }).llm } }).eq("id", orgId).select("id"),
    "elegir el modelo",
  );
  const miembro = await db.from("user_organizations").select("id").eq("organization_id", orgId).eq("user_id", usuario).maybeSingle();
  if (!miembro.data) {
    exigir(
      await db.from("user_organizations").insert({ organization_id: orgId, user_id: usuario, role: "admin", accepted_at: new Date().toISOString() }).select("id"),
      "sumar al administrador",
    );
  }

  // Stock: se rehace entero, para que siempre sea el del archivo.
  const borrado = await db.from("catalog_products").delete().eq("organization_id", orgId);
  if (borrado.error) throw new Error(`limpiar el stock: ${borrado.error.message}`);
  const stock = leerStock();
  const productos = exigir(
    await db.from("catalog_products").insert(
      stock.map((u) => ({
        organization_id: orgId,
        codigo: u.codigo,
        nome: `${u.marca} ${u.modelo} ${u.version} ${u.anio}`,
        marca: u.marca,
        categoria: u.categoria,
        preco_cents: u.precio * 100,
        moeda: u.moneda,
        quantidade: 1,
      })),
    ).select("id, codigo"),
    "cargar el stock",
  );
  exigir(
    await db.from("catalog_vehicle_details").insert(
      stock.map((u) => ({
        organization_id: orgId,
        product_id: productos.find((p) => p.codigo === u.codigo)!.id,
        condicion: u.condicion,
        modelo: u.modelo,
        version: u.version,
        anio: u.anio,
        kilometros: u.kilometros,
        combustible: u.combustible,
        transmision: u.transmision,
        color: u.color,
        estado: u.estado,
      })),
    ).select("product_id"),
    "cargar las fichas",
  );

  // Agenda: la visita (la crea la migración 9908) con responsable y horario.
  exigir(
    await db.from("calendar_event_types").update({ default_owner_user_id: usuario, is_active: true }).eq("organization_id", orgId).eq("slug", "visita-a-la-agencia").select("id").single(),
    "poner responsable a la visita",
  );
  exigir(
    await db.from("attendant_availability").upsert(
      {
        organization_id: orgId,
        user_id: usuario,
        is_available: true,
        schedule: { timezone: "America/Argentina/Buenos_Aires", windows: DIAS.map((dow) => ({ dow, start: "09:00", end: "19:00" })) },
      },
      { onConflict: "organization_id,user_id" },
    ).select("user_id"),
    "cargar el horario",
  );

  // Clave del proveedor: copia de la fila cifrada (la cifra la app, no se ve acá).
  let credencialId: string | null = null;
  if (versionOrigen.credential_id) {
    const cred = exigir(await db.from("ai_provider_credentials").select("*").eq("id", versionOrigen.credential_id).single(), "leer la credencial de origen");
    const { id: _id, created_at: _c, updated_at: _u, ...copia } = cred;
    const previa = await db.from("ai_provider_credentials").select("id").eq("organization_id", orgId).eq("provider", cred.provider).limit(1).maybeSingle();
    const fila = { ...copia, organization_id: orgId };
    credencialId = exigir(
      previa.data
        ? await db.from("ai_provider_credentials").update(fila).eq("id", previa.data.id).select("id").single()
        : await db.from("ai_provider_credentials").insert(fila).select("id").single(),
      "copiar la credencial",
    ).id as string;
  }

  // Agente y su única versión, en borrador: nunca atiende a nadie.
  const prompt = promptDeLaRama();
  const agentePrevio = await db.from("ai_agents").select("id").eq("organization_id", orgId).eq("is_default", true).maybeSingle();
  const agentId = (agentePrevio.data ?? exigir(
    await db.from("ai_agents").insert({ organization_id: orgId, name: "Agente de prueba", system_prompt: prompt, kind: "mcp_agent", is_default: true, is_active: true, created_by: usuario }).select("id").single(),
    "crear el agente",
  )).id as string;
  const embudo = exigir(await db.from("crm_pipelines").select("id").eq("organization_id", orgId).eq("slug", "ventas").single(), "leer el embudo Ventas");
  const { id: _v, created_at: _vc, published_at: _vp, superseded_at: _vs, provisioning_origin: _vo, ...config } = versionOrigen;
  const version = {
    ...config,
    organization_id: orgId,
    agent_id: agentId,
    version_number: 1,
    status: "draft",
    system_prompt: prompt,
    credential_id: credencialId,
    channel_session_id: null,
    pipeline_ids: [embudo.id],
    knowledge_source_ids: [],
    created_by: usuario,
  };
  const versionPrevia = await db.from("ai_agent_versions").select("id").eq("agent_id", agentId).eq("version_number", 1).maybeSingle();
  const versionId = exigir(
    versionPrevia.data
      ? await db.from("ai_agent_versions").update(version).eq("id", versionPrevia.data.id).select("id").single()
      : await db.from("ai_agent_versions").insert(version).select("id").single(),
    "crear la versión",
  ).id as string;

  // Token del runner: uno solo vigente, de 30 días.
  await db.from("api_tokens").update({ revoked_at: new Date().toISOString() }).eq("organization_id", orgId).is("revoked_at", null);
  const prefix = `dsk_qaag_${randomBytes(3).toString("hex")}`;
  const token = `${prefix}_${randomBytes(32).toString("base64url")}`;
  exigir(
    await db.from("api_tokens").insert({
      organization_id: orgId,
      created_by: usuario,
      name: "Pruebas del agente",
      prefix,
      token_hash: `\\x${createHash("sha256").update(token).digest("hex")}`,
      scopes: ["config:write", "role:admin"],
      expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    }).select("id"),
    "emitir el token",
  );

  const estado: Estado = { organizationId: orgId, agentId, versionId, token };
  fs.writeFileSync(ESTADO, JSON.stringify(estado, null, 2), { mode: 0o600 });
  console.info(`Agencia de prueba lista: ${stock.length} unidades, agente en borrador (${versionOrigen.model}).`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
