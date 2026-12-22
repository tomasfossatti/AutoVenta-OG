/**
 * FORK AUTOVENTA — el grupo de WhatsApp elegido como el del stock (migration
 * 9911), leído con el cliente de la SESIÓN. Lo usan los lotes de fotos (etapa
 * 3) y las novedades (etapa 4): las dos lecturas y todas las escrituras atan lo
 * que tocan a la conversación de ESTE grupo.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export interface GrupoDelStock {
  id: string;
  nombre: string | null;
  /** Falso cuando la conexión lo desvinculó: no entra nada nuevo. */
  activo: boolean;
  conversationId: string | null;
}

export async function grupoElegido(db: SupabaseClient, orgId: string): Promise<GrupoDelStock | null> {
  const { data: eleccion, error } = await db
    .from("autoventa_grupo_de_stock")
    .select("channel_session_group_id")
    .eq("organization_id", orgId)
    .maybeSingle();
  if (error) throw new Error(`autoventa_grupo_de_stock: ${error.message}`);
  const grupoId = (eleccion as { channel_session_group_id: string | null } | null)?.channel_session_group_id;
  if (!grupoId) return null;
  const { data: g, error: errG } = await db
    .from("channel_session_groups")
    .select("id, subject, enabled, conversation_id")
    .eq("organization_id", orgId)
    .eq("id", grupoId)
    .maybeSingle();
  if (errG) throw new Error(`channel_session_groups: ${errG.message}`);
  if (!g) return null;
  const fila = g as { id: string; subject: string | null; enabled: boolean; conversation_id: string | null };
  return { id: fila.id, nombre: fila.subject, activo: fila.enabled, conversationId: fila.conversation_id };
}

/** Error de RLS o de GRANT: la sesión no puede escribir eso (papel bajo, o fila de otra organización). */
export function sinPermiso(mensaje: string): boolean {
  return mensaje.includes("row-level security") || mensaje.includes("permission denied");
}
