/**
 * Siembra dos agencias de QA inventadas para `qa-recorrido.mts`: una con gerente,
 * vendedor, logo y stock, y otra solo para comprobar que no ve lo de la primera.
 * Con `--apagar` borra todo. Es para la base LOCAL: se niega a correr contra otra.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL_DE_LA_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(URL_DE_LA_BASE)) throw new Error("solo contra la base local");
const admin = createClient(URL_DE_LA_BASE, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const SLUGS = ["qa-marketplace", "qa-marketplace-otra"];
const CORREOS = { gerente: "qa-mkt-gerente@autoventa.invalid", vendedor: "qa-mkt-vendedor@autoventa.invalid", otra: "qa-mkt-otra@autoventa.invalid" };
const CREDS = join(tmpdir(), "qa-autoventa-marketplace.json");

const exigir = <T,>(r: { data: T; error: { message: string } | null }, que: string): NonNullable<T> => {
  if (r.error || !r.data) throw new Error(`${que}: ${r.error?.message ?? "sin datos"}`);
  return r.data as NonNullable<T>;
};

async function apagar() {
  const { error } = await admin.from("organizations").delete().in("slug", SLUGS);
  if (error) throw new Error(`borrar: ${error.message}`);
  const { data: lista } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of lista.users.filter((x) => Object.values(CORREOS).includes(x.email ?? ""))) await admin.auth.admin.deleteUser(u.id);
  rmSync(CREDS, { force: true });
}

/** Una "foto" dibujada: cielo, piso y un auto del color pedido. */
const dibujo = (cuerpo: string, cielo: string, giro = 0) => `<body style="margin:0;overflow:hidden"><svg width="${giro ? 1200 : 1600}" height="${giro ? 1600 : 1200}" viewBox="${giro ? "0 0 600 800" : "0 0 800 600"}">
  <g ${giro ? 'transform="translate(0 800) rotate(-90)"' : ""}><rect width="800" height="600" fill="${cielo}"/><rect y="400" width="800" height="200" fill="#6b7078"/>
  <path d="M90 420 L110 345 Q120 325 160 318 L250 300 L330 235 Q350 222 385 222 L520 224 Q550 226 570 246 L620 304 L685 322 Q712 332 714 360 L716 420 Z" fill="${cuerpo}"/>
  <path d="M345 250 L280 302 L440 302 L440 240 L385 238 Q360 238 345 250 Z M456 240 L456 302 L592 302 L556 256 Q545 242 520 241 Z" fill="#1b2430"/>
  <circle cx="220" cy="420" r="50" fill="#15171a"/><circle cx="220" cy="420" r="24" fill="#c9ccd1"/>
  <circle cx="590" cy="420" r="50" fill="#15171a"/><circle cx="590" cy="420" r="24" fill="#c9ccd1"/></g></svg></body>`;

/** El EXIF con el que un celular dice "girala 90 grados". */
function comoDeCelular(jpeg: Buffer): Buffer {
  const tiff = Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  const cuerpo = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const largo = Buffer.alloc(2);
  largo.writeUInt16BE(cuerpo.length + 2);
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1]), largo, cuerpo, jpeg.subarray(2)]);
}

async function sembrar() {
  await apagar();
  const senha = randomBytes(12).toString("base64url");
  const usuario = async (email: string, nombre: string) =>
    exigir(
      await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { full_name: nombre, locale: "es" } }),
      email,
    ).user!.id;
  const [gerente, vendedor, otra] = [
    await usuario(CORREOS.gerente, "Gerente QA"),
    await usuario(CORREOS.vendedor, "Vendedor QA"),
    await usuario(CORREOS.otra, "Otra QA"),
  ];
  const agencia = async (slug: string, nombre: string, created_by: string) =>
    (
      exigir(
        await admin
          .from("organizations")
          .insert({
            slug, display_name: nombre, legal_name: `${nombre} SRL`, locale: "es", timezone: "America/Argentina/Buenos_Aires",
            currency: "ARS", country: "AR", created_by, onboarded_at: new Date().toISOString(),
          } as never)
          .select("id")
          .single(),
        slug,
      ) as { id: string }
    ).id;
  const orgId = await agencia(SLUGS[0]!, "Autos del Valle", gerente);
  const otraOrg = await agencia(SLUGS[1]!, "Otra Agencia", otra);
  const accepted_at = new Date().toISOString();
  exigir(
    await admin
      .from("user_organizations")
      .insert([
        { user_id: gerente, organization_id: orgId, role: "manager", accepted_at },
        { user_id: vendedor, organization_id: orgId, role: "agent", accepted_at },
        { user_id: otra, organization_id: otraOrg, role: "admin", accepted_at },
      ] as never)
      .select("user_id"),
    "miembros",
  );
  // La dirección está; el WhatsApp de ventas falta a propósito: lo carga el gerente en la pantalla.
  exigir(
    await admin
      .from("autoventa_fichas")
      .insert({ organization_id: orgId, marca: { color_fondo: "#12305c", color_acento: "#f28c1e" }, negocio: { direccion: "Calle Ficticia 123, Neuquén" } } as never)
      .select("organization_id"),
    "ficha",
  );

  const navegador = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const pagina = await navegador.newPage({ viewport: { width: 1600, height: 1200 } });
  await pagina.setContent(`<div id="l" style="width:560px;height:200px;background:#12305c;color:#fff;font:900 62px sans-serif;display:grid;place-content:center;text-align:center;line-height:1">
    AUTOS<br>DEL VALLE<i style="display:block;height:16px;margin-top:14px;background:#f28c1e"></i></div>`);
  const logo = `${orgId}/${randomUUID()}.png`;
  const subida = await admin.storage.from("brand-logos").upload(logo, await pagina.locator("#l").screenshot(), { contentType: "image/png" });
  if (subida.error) throw new Error(`logo: ${subida.error.message}`);
  exigir(
    await admin.from("organizations").update({ settings: { branding: { logo_path: logo, accent_hex: "#f28c1e" } } } as never).eq("id", orgId).select("id"),
    "marca",
  );

  const autos = [
    { codigo: "HLX", marca: "Toyota", preco: 38_500_000_00, moeda: "ARS", fotos: ["", "", "celular"], color: "#c8ccd2", descricao: "Único dueño, service oficial al día.\nSe entrega con dos llaves.",
      ficha: { condicion: "usado", modelo: "Hilux", version: "SRV 2.8 4x4", anio: 2021, kilometros: 62000, combustible: "diesel", transmision: null, color: "Plata" } },
    { codigo: "GOL", marca: "Volkswagen", preco: 6_200_000_00, moeda: "ARS", fotos: ["celular"], color: "#b3282d", descricao: null,
      ficha: { condicion: "usado", modelo: "Gol", version: "Trend 1.6", anio: 2018, kilometros: 87000, combustible: "nafta", transmision: "manual", color: "Rojo", carroceria: "hatchback", tipo_de_precio: "entrega" } },
    { codigo: "AMK", marca: "Volkswagen", preco: 52_000_00, moeda: "USD", fotos: [""], color: "#3b4654", descricao: null,
      ficha: { condicion: "0km", modelo: "Amarok", version: "V6 Extreme", anio: 2026, kilometros: 0, combustible: "diesel", transmision: "automatica", color: "Gris", carroceria: "pickup" } },
    { codigo: "ETS", marca: "Toyota", preco: 0, moeda: "ARS", fotos: [], color: "#fff", descricao: null,
      ficha: { condicion: "usado", modelo: "Etios", version: null, anio: 2019, kilometros: null, combustible: null, transmision: null, color: null } },
  ];
  const productos: Record<string, string> = {};
  for (const [n, a] of autos.entries()) {
    const nome = [a.marca, a.ficha.modelo, a.ficha.version].filter(Boolean).join(" ");
    const created_at = new Date(Date.now() - n * 86_400_000).toISOString();
    const { id } = exigir(
      await admin
        .from("catalog_products")
        .insert({ organization_id: orgId, codigo: a.codigo, nome, marca: a.marca, preco_cents: a.preco, moeda: a.moeda, descricao: a.descricao, created_at } as never)
        .select("id")
        .single(),
      a.codigo,
    ) as { id: string };
    exigir(await admin.from("catalog_vehicle_details").insert({ product_id: id, organization_id: orgId, estado: "disponible", ...a.ficha } as never).select("product_id"), `ficha ${a.codigo}`);
    const caminos: string[] = [];
    for (const [i, tipo] of a.fotos.entries()) {
      const celular = tipo === "celular";
      await pagina.setViewportSize(celular ? { width: 1200, height: 1600 } : { width: 1600, height: 1200 });
      await pagina.setContent(dibujo(a.color, ["#bcd3e6", "#d8dfe6", "#e8d9c2"][i]!, celular ? 90 : 0));
      const jpeg = await pagina.screenshot({ type: "jpeg", quality: 85 });
      const camino = `${orgId}/${id}/${randomUUID()}.jpg`;
      const { error } = await admin.storage.from("catalog-photos").upload(camino, celular ? comoDeCelular(jpeg) : jpeg, { contentType: "image/jpeg" });
      if (error) throw new Error(`foto ${a.codigo}: ${error.message}`);
      caminos.push(camino);
    }
    if (caminos.length) exigir(await admin.from("catalog_products").update({ fotos: caminos } as never).eq("id", id).select("id"), `fotos ${a.codigo}`);
    productos[a.codigo] = id;
  }
  await navegador.close();
  writeFileSync(CREDS, JSON.stringify({ senha, ...CORREOS, orgId, productos }), { mode: 0o600 });
}

if (process.argv.includes("--apagar")) await apagar();
else await sembrar();
console.info("listo");
