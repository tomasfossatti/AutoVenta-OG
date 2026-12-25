import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";

import { TTL_CURTO_MS } from "../../../lib/auth/cache-curto";
import { credenciaisSupabaseDeTeste } from "../../../scripts/lib/env-de-teste";

/**
 * El idioma de la persona, en las pruebas de AutoVenta.
 *
 * AutoVenta sacó el selector ES/PT de la barra superior (`8e905bb3d`): nadie
 * cambia de idioma desde la pantalla. La preferencia (`user_metadata.locale`)
 * sigue existiendo y sigue mandando sobre la de la organización, así que las
 * pruebas la escriben en la base y miden lo mismo de antes: qué ve la persona.
 */
type Idioma = "pt-BR" | "es";

function comoServicio() {
  const c = credenciaisSupabaseDeTeste();
  return createClient(c.url, c.serviceRole, { auth: { autoRefreshToken: false, persistSession: false } });
}

/**
 * Escribe la preferencia (`null` = seguir a la organización). Antes de entrar
 * alcanza con esto: la sesión nueva la lee en la primera pantalla.
 */
export async function definirIdioma(userId: string | undefined, codigo: Idioma | null): Promise<void> {
  if (!userId) throw new Error("idioma: `.e2e-creds.json` sin el id de la persona; corré seed-e2e-credentials.ts");
  const db = comoServicio();
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data.user) throw new Error(`idioma: no encontré a la persona ${userId}: ${error?.message}`);
  const grabado = await db.auth.admin.updateUserById(userId, {
    user_metadata: { ...data.user.user_metadata, locale: codigo },
  });
  if (grabado.error) throw new Error(`idioma: ${grabado.error.message}`);
}

/** Quién está logueado en esta página, leído de la cookie de sesión de `@supabase/ssr`. */
async function personaLogueada(page: Page): Promise<string> {
  const partes = (await page.context().cookies())
    .filter((c) => /^sb-deskcomm-auth(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const crudo = decodeURIComponent(partes.map((c) => c.value).join(""));
  if (!crudo) throw new Error("idioma: no hay sesión abierta en esta página");
  const json = crudo.startsWith("base64-") ? Buffer.from(crudo.slice(7), "base64url").toString() : crudo;
  const { access_token } = JSON.parse(json) as { access_token: string };
  return (JSON.parse(Buffer.from(access_token.split(".")[1]!, "base64url").toString()) as { sub: string }).sub;
}

/**
 * Cambia el idioma con la sesión ya abierta y recarga hasta que la pantalla lo
 * muestre. El usuario de la sesión vive en la caché corta de la autorización
 * (#3696): lo escrito por fuera del producto tarda hasta `TTL_CURTO_MS`.
 */
export async function trocarIdioma(page: Page, codigo: Idioma): Promise<void> {
  const menu = page.getByRole("button", { name: codigo === "es" ? /^Menú del usuario/ : /^Menu do usuário/ });
  await definirIdioma(await personaLogueada(page), codigo);
  await expect(async () => {
    await page.reload();
    await expect(menu).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: TTL_CURTO_MS + 30_000, intervals: [1_000, 3_000, 5_000] });
  await page.waitForLoadState("networkidle", { timeout: 60_000 });
}
