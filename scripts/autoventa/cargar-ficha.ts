/**
 * Carga la ficha de una agencia desde un JSON (fork AutoVenta, F1).
 *
 *   pnpm exec tsx scripts/autoventa/cargar-ficha.ts <org-slug> <archivo.json>
 *
 * El JSON tiene las secciones de la ficha (`marca`, `negocio`, `canales`,
 * `contenido`, `pauta`); las que falten no se tocan. Cada sección se valida con
 * los mismos esquemas que la pantalla (`lib/autoventa/ficha.ts`) y se guarda
 * con la clave de servicio de `.env.local`.
 *
 * ⚠️ Los datos reales de una agencia NO van al repo: dejá el JSON fuera del
 * checkout. El formato está en `scripts/autoventa/ejemplo-ficha.json`, con
 * datos inventados.
 */
import { createClient } from "@supabase/supabase-js";
import * as fs from "node:fs";
import * as path from "node:path";

import { SECCIONES, guardarSeccion, validarSeccion } from "@/lib/autoventa/ficha";

function loadEnv(): Record<string, string> {
  const out: Record<string, string> = { ...process.env } as Record<string, string>;
  for (const file of [".env", ".env.local"]) {
    const p = path.join(process.cwd(), file);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !out[m[1]!]) out[m[1]!] = m[2]!.replace(/^"(.*)"$/, "$1");
    }
  }
  return out;
}

async function main() {
  const [slug, archivo] = process.argv.slice(2);
  if (!slug || !archivo) {
    console.error("Uso: pnpm exec tsx scripts/autoventa/cargar-ficha.ts <org-slug> <archivo.json>");
    process.exit(2);
  }
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local.");
    process.exit(2);
  }

  const json = JSON.parse(fs.readFileSync(archivo, "utf8")) as Record<string, unknown>;
  const desconocidas = Object.keys(json).filter((k) => !(SECCIONES as readonly string[]).includes(k));
  if (desconocidas.length) {
    console.error(`Secciones desconocidas: ${desconocidas.join(", ")}`);
    process.exit(1);
  }
  // Primero se valida todo: si una sección está mal, no se guarda ninguna.
  for (const seccion of SECCIONES) {
    if (!(seccion in json)) continue;
    const v = validarSeccion(seccion, json[seccion]);
    if (!v.ok) {
      console.error(`${v.error.campo}: ${v.error.mensaje}`);
      process.exit(1);
    }
  }

  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: org, error } = await db.from("organizations").select("id").eq("slug", slug).maybeSingle();
  if (error || !org) {
    console.error(error ? `No se pudo consultar la base: ${error.message}` : `No se encontró la organización "${slug}".`);
    process.exit(1);
  }

  for (const seccion of SECCIONES) {
    if (!(seccion in json)) continue;
    const r = await guardarSeccion(db, org.id as string, seccion, json[seccion], null);
    if (!r.ok) {
      console.error(`No se pudo guardar ${seccion}: ${r.motivo === "invalido" ? r.error.mensaje : r.motivo}`);
      process.exit(1);
    }
    console.info(`✓ ${seccion}`);
  }
}

void main();
