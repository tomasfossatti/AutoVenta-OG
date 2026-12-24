/**
 * Siembra una agencia de QA inventada, recién creada y sin pasar por el alta, para
 * la prueba en pantalla de `qa-recorrido.mts`; con `--stock` le carga los autos y
 * con `--apagar` borra todo. Es para la base LOCAL: se niega a correr contra otra.
 *
 *   pnpm exec tsx --env-file=.env.e2e evidence/autoventa-marca-y-catalogo/qa-sembrar.mts [--stock | --apagar]
 */
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";

const URL_DE_LA_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(URL_DE_LA_BASE)) throw new Error("solo contra la base local");
const admin = createClient(URL_DE_LA_BASE, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const SLUG = "qa-autoventa-marca";
const DUENO = "qa-marca-dueno@autoventa.invalid";
const VENDEDOR = "qa-marca-vendedor@autoventa.invalid";
const CREDS = join(tmpdir(), "qa-autoventa-marca.json");

const exigir = <T,>(r: { data: T; error: { message: string } | null }, que: string): NonNullable<T> => {
  if (r.error || !r.data) throw new Error(`${que}: ${r.error?.message ?? "sin datos"}`);
  return r.data as NonNullable<T>;
};

async function apagar() {
  const { data: org } = await admin.from("organizations").select("id").eq("slug", SLUG).maybeSingle();
  if (org) {
    const { error } = await admin.from("organizations").delete().eq("id", org.id);
    if (error) throw new Error(`borrar: ${error.message}`);
  }
  const { data: lista } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of lista.users.filter((x) => x.email === DUENO || x.email === VENDEDOR)) await admin.auth.admin.deleteUser(u.id);
  rmSync(CREDS, { force: true });
}

async function sembrar() {
  await apagar();
  const senha = randomBytes(12).toString("base64url");
  const usuario = async (email: string, nombre: string) =>
    exigir(
      await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { full_name: nombre, locale: "es" } }),
      email,
    ).user!.id;
  const dueno = await usuario(DUENO, "Dueño QA");
  const vendedor = await usuario(VENDEDOR, "Vendedor QA");
  const org = exigir(
    await admin
      .from("organizations")
      .insert({
        slug: SLUG, display_name: "Minha Empresa", legal_name: "Autos del Valle SRL", locale: "es",
        timezone: "America/Argentina/Buenos_Aires", currency: "ARS", country: "AR", created_by: dueno,
      } as never)
      .select("id")
      .single(),
    "organización",
  ) as { id: string };
  exigir(
    await admin
      .from("user_organizations")
      .insert([
        { user_id: dueno, organization_id: org.id, role: "admin", accepted_at: new Date().toISOString() },
        { user_id: vendedor, organization_id: org.id, role: "agent", accepted_at: new Date().toISOString() },
      ] as never)
      .select("user_id"),
    "miembros",
  );
  writeFileSync(CREDS, JSON.stringify({ senha, dueno: DUENO, vendedor: VENDEDOR, orgId: org.id, slug: SLUG }), { mode: 0o600 });
}

/** Una "foto" dibujada: cielo, piso y un auto del color pedido. */
const dibujo = (cuerpo: string, cielo: string, vuelta: number) => `<body style="margin:0"><svg width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="${cielo}"/><rect y="400" width="800" height="200" fill="#6b7078"/>
  <g transform="translate(${vuelta * 40 - 40} 0) scale(${1 + vuelta * 0.05})">
  <path d="M90 420 L110 345 Q120 325 160 318 L250 300 L330 235 Q350 222 385 222 L520 224 Q550 226 570 246 L620 304 L685 322 Q712 332 714 360 L716 420 Z" fill="${cuerpo}"/>
  <path d="M345 250 L280 302 L440 302 L440 240 L385 238 Q360 238 345 250 Z M456 240 L456 302 L592 302 L556 256 Q545 242 520 241 Z" fill="#1b2430"/>
  <circle cx="220" cy="420" r="50" fill="#15171a"/><circle cx="220" cy="420" r="24" fill="#c9ccd1"/>
  <circle cx="590" cy="420" r="50" fill="#15171a"/><circle cx="590" cy="420" r="24" fill="#c9ccd1"/></g></svg></body>`;

async function stock() {
  const creds = JSON.parse(readFileSync(CREDS, "utf8")) as { orgId: string };
  const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
  const autos = [
    { codigo: "HLX", nome: "Toyota Hilux SRV 2.8 4x4", marca: "Toyota", preco: 18_500_000_00, moeda: "ARS", dias: 2, fotos: 4, color: "#c8ccd2",
      descricao: "Único dueño, service oficial al día. Cubiertas nuevas.\nSe entrega con dos llaves.",
      ficha: { condicion: "usado", modelo: "Hilux", version: "SRV 2.8 4x4", anio: 2021, kilometros: 62000, combustible: "diesel", transmision: "automatica", color: "Plata" } },
    { codigo: "AMK", nome: "Volkswagen Amarok V6 Extreme", marca: "Volkswagen", preco: 52_000_00, moeda: "USD", dias: 5, fotos: 2, color: "#3b4654", descricao: null,
      ficha: { condicion: "0km", modelo: "Amarok", version: "V6 Extreme", anio: 2026, kilometros: 0, combustible: "diesel", transmision: "automatica", color: "Gris Indio" } },
    { codigo: "ETS", nome: "Toyota Etios XLS", marca: "Toyota", preco: 0, moeda: "ARS", dias: 30, fotos: 0, color: "#fff", descricao: "No es único dueño.",
      ficha: { condicion: "usado", modelo: "Etios", version: "XLS", anio: 2019, kilometros: 98000, combustible: "nafta", transmision: "manual", color: "Blanco" } },
    { codigo: "GOL", nome: "Volkswagen Gol Trend 1.6 Trendline con un nombre bastante largo", marca: "Volkswagen", preco: 11_200_000_00, moeda: "ARS", dias: 40, fotos: 1, color: "#b3282d", descricao: "Listo para transferir.",
      ficha: { condicion: "usado", modelo: "Gol", version: "Trendline", anio: 2018, kilometros: 87000, combustible: "nafta", transmision: "manual", color: "Rojo" } },
    { codigo: "CRN", nome: "Fiat Cronos Drive 1.3", marca: "Fiat", preco: 16_500_000_00, moeda: "ARS", dias: 60, fotos: 1, color: "#2c5aa0", descricao: null,
      ficha: { condicion: "usado", modelo: "Cronos", version: "Drive 1.3", anio: 2022, kilometros: 41000, combustible: "nafta", transmision: "manual", color: "Azul" } },
  ];
  const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const pagina = await navegador.newPage({ viewport: { width: 800, height: 600 } });
  const productos: Record<string, string> = {};
  for (const a of autos) {
    const { id } = exigir(
      await admin
        .from("catalog_products")
        .insert({ organization_id: creds.orgId, codigo: a.codigo, nome: a.nome, marca: a.marca, preco_cents: a.preco, moeda: a.moeda, descricao: a.descricao, created_at: hace(a.dias) } as never)
        .select("id")
        .single(),
      a.codigo,
    ) as { id: string };
    exigir(await admin.from("catalog_vehicle_details").insert({ product_id: id, organization_id: creds.orgId, estado: "disponible", ...a.ficha } as never).select("product_id"), `ficha ${a.codigo}`);
    const caminos: string[] = [];
    for (let i = 0; i < a.fotos; i++) {
      await pagina.setContent(dibujo(a.color, ["#bcd3e6", "#d8dfe6", "#e8d9c2", "#c3d6c8"][i % 4]!, i));
      const camino = `${creds.orgId}/${id}/${randomUUID()}.jpg`;
      const { error } = await admin.storage.from("catalog-photos").upload(camino, await pagina.screenshot({ type: "jpeg", quality: 80 }), { contentType: "image/jpeg" });
      if (error) throw new Error(`foto ${a.codigo}: ${error.message}`);
      caminos.push(camino);
    }
    if (caminos.length) exigir(await admin.from("catalog_products").update({ fotos: caminos } as never).eq("id", id).select("id"), `fotos ${a.codigo}`);
    productos[a.codigo] = id;
  }
  await navegador.close();
  // El resto del alta tiene sus propias pruebas: acá se da por terminada.
  exigir(await admin.from("organizations").update({ onboarded_at: new Date().toISOString() } as never).eq("id", creds.orgId).select("id"), "alta");
  writeFileSync(CREDS, JSON.stringify({ ...creds, productos }), { mode: 0o600 });
}

if (process.argv.includes("--apagar")) await apagar();
else if (process.argv.includes("--stock")) await stock();
else await sembrar();
console.info("listo");
