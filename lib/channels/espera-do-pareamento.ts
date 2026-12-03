/**
 * Quanto tempo o diálogo de pareamento (Central de Conexões) espera antes de
 * admitir que travou.
 *
 * O diálogo pergunta o estado da sessão a cada 3 s e só sabia desenhar quatro
 * desfechos: QR, conectado, FAILED e STOPPED. Qualquer outra coisa virava
 * "Preparando o código…" com spinner, sem prazo e sem botão. Dois casos reais
 * caíam ali para sempre:
 *
 *  - O NOWEB que sobe com uma credencial que o WhatsApp já revogou (o celular
 *    desvinculou o aparelho) pode ficar em STARTING tentando reconectar, sem
 *    nunca chegar a FAILED. O único botão que resolve, "Gerar novo QR", só
 *    aparecia em FAILED/STOPPED.
 *  - A consulta de estado falhando (WAHA fora do ar, 502): o erro era engolido
 *    e o estado inicial "STARTING" ficava na tela.
 *
 * A contagem é por CONSULTA, não por relógio, de propósito: com a aba oculta o
 * diálogo não pergunta nada, então só o tempo em que alguém está olhando conta.
 */

/** Estados em que o diálogo já tem o que mostrar: não há espera a medir. */
const ESTADOS_COM_DESFECHO = new Set(["SCAN_QR_CODE", "WORKING", "FAILED", "STOPPED"]);

/**
 * 20 consultas × 3 s ≈ 1 minuto em espera. Um NOWEB com credencial boa chega a
 * WORKING (ou a SCAN_QR_CODE, sem credencial) em poucos segundos; um minuto é
 * folga larga para não oferecer descartar o vínculo de quem só estava lento.
 */
export const CONSULTAS_ATE_DESISTIR_DE_ESPERAR = 20;

/** 5 falhas seguidas ≈ 15 s sem conseguir perguntar o estado ao servidor. */
export const FALHAS_ATE_AVISAR = 5;

export type TravaDoPareamento = "sem_resposta" | "inalcancavel" | null;

export type ContagemDaEspera = { consultasEsperando: number; falhasSeguidas: number };

export const ESPERA_ZERADA: ContagemDaEspera = { consultasEsperando: 0, falhasSeguidas: 0 };

/** Conta uma consulta que respondeu com `status`. */
export function aposConsulta(antes: ContagemDaEspera, status: string): ContagemDaEspera {
  if (ESTADOS_COM_DESFECHO.has(status)) return ESPERA_ZERADA;
  return { consultasEsperando: antes.consultasEsperando + 1, falhasSeguidas: 0 };
}

/** Conta uma consulta que não respondeu (rede, 502 do transporte). */
export function aposFalha(antes: ContagemDaEspera): ContagemDaEspera {
  return { ...antes, falhasSeguidas: antes.falhasSeguidas + 1 };
}

/**
 * O que a tela diz da espera. "inalcancavel" vence: se o servidor não responde,
 * oferecer descartar o vínculo seria agir no escuro.
 */
export function travaDoPareamento(c: ContagemDaEspera): TravaDoPareamento {
  if (c.falhasSeguidas >= FALHAS_ATE_AVISAR) return "inalcancavel";
  if (c.consultasEsperando >= CONSULTAS_ATE_DESISTIR_DE_ESPERAR) return "sem_resposta";
  return null;
}
