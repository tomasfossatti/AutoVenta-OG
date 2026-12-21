import { ORDEM_DA_ESPERA } from "@/lib/inbox/comando-da-conversa";

/**
 * Orden de la LISTA de la pestaña "Cola" en AutoVenta: la espera más reciente
 * arriba y la más vieja al final.
 *
 * Usa la misma columna que `ORDEM_DA_ESPERA` (`awaiting_since`, el primer
 * mensaje del cliente sin respuesta) para que la píldora "Esperando hace…" crezca
 * de arriba hacia abajo. Cambia solo la dirección. Las conversaciones que nunca
 * recibieron mensaje del cliente quedan al final, igual que en el original.
 *
 * Solo lo pide el inbox (`?orden=reciente`, en `useConversationsRealtime`). El
 * panel de atención, que corta en 100 y necesita a los que más esperan, y la IA
 * siguen con `ORDEM_DA_ESPERA`, igual que la posición que escucha el cliente (el
 * que más espera es el 1º). Por eso la fila de la lista no muestra ese número:
 * con este orden lo contradiría.
 */
export const ORDEN_DE_LA_COLA = {
  coluna: ORDEM_DA_ESPERA.coluna,
  opcoes: { ascending: false, nullsFirst: false },
} as const;
