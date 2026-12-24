import type { EstadoEnMarketplace } from "@/lib/autoventa/marketplace/reglas";

/** El nombre y el color de cada estado, iguales en la lista y en el detalle. */
export const ESTADO: Record<EstadoEnMarketplace, { rotulo: string; variante: "neutral" | "success" | "info" | "error" }> = {
  pendiente: { rotulo: "Pendente", variante: "neutral" },
  en_revision: { rotulo: "Em revisão", variante: "info" },
  publicada: { rotulo: "Publicada", variante: "success" },
  rechazada: { rotulo: "Rejeitada", variante: "error" },
  dada_de_baja: { rotulo: "Dada de baixa", variante: "neutral" },
};
