/**
 * Los avisos a la agencia sobre financiación — fork AutoVenta.
 *
 * Usan el tipo `other` de la Central, que ya sabe abrir el negocio, y se
 * reconocen por el título (como `lib/leads/aviso-de-etapa.ts`). El texto no lleva
 * nombre ni DNI: también sale en la pantalla bloqueada del celular.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const TITULO_DE_PRECALIFICACION = "Precalificación para cargar en la financiera";

type Aviso = { kind: string; ref_kind: string | null; ref_id?: string | null; title?: string | null };

export const esAvisoDeFinanciacion = (a: Aviso): boolean =>
  a.kind === "other" && a.ref_kind === "lead" && a.title === TITULO_DE_PRECALIFICACION;

export async function avisarPrecalificacion(
  db: SupabaseClient,
  organizationId: string,
  leadId: string,
  detalle: string,
): Promise<boolean> {
  const { error } = await db.from("agent_inbox_items").insert({
    organization_id: organizationId,
    kind: "other",
    severity: "warn",
    title: TITULO_DE_PRECALIFICACION,
    body: `Un cliente autorizó la consulta de su crédito: ${detalle}. Abrí el negocio, hacé la consulta y cargá el resultado.`,
    ref_kind: "lead",
    ref_id: leadId,
    status: "open",
  });
  return !error;
}

export async function cerrarAvisoDePrecalificacion(db: SupabaseClient, organizationId: string, leadId: string): Promise<string | null> {
  const { error } = await db
    .from("agent_inbox_items")
    .update({ status: "resolved", resolved_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("kind", "other")
    .eq("ref_kind", "lead")
    .eq("ref_id", leadId)
    .eq("title", TITULO_DE_PRECALIFICACION)
    .in("status", ["open", "ack"]);
  return error?.message ?? null;
}
