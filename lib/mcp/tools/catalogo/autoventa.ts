/**
 * Capacidades do fork AutoVenta — o usado em parte de pagamento (etapa 3).
 *
 * Nenhuma das duas da tasação põe valor no usado: a tasação é de uma pessoa da
 * equipe. A da seña (parte 2) só lê: registrar seña é de uma pessoa.
 */
import { declararTools } from "./tipos";

export const TOOLS_AUTOVENTA = declararTools([
  {
    name: "autoventa_ver_tasacion",
    category: "read",
    rotulo: "Consultar a tasação do usado",
    explicacao:
      "Mostra se a equipe já tasou o usado que o cliente entrega em parte de pagamento, e o valor só quando a oferta está vigente — para o assistente nunca estimar quanto vale o carro.",
    oQueToca: "Tasação do usado",
    risco: "seguro",
    pacotes: ["vender"],
  },
  {
    name: "autoventa_pedir_tasacion",
    category: "write",
    rotulo: "Pedir a tasação do usado",
    explicacao:
      "Avisa a equipe que um cliente quer entregar o carro em parte de pagamento, com o resumo do que ele contou. Não põe valor: quem tasa é uma pessoa.",
    oQueToca: "Tasação do usado",
    risco: "atencao",
    pacotes: ["vender"],
  },
  {
    name: "autoventa_ver_cierre",
    category: "read",
    rotulo: "Consultar a seña e a papelada",
    explicacao:
      "Mostra se a operação tem seña registrada, qual unidade ficou reservada, como estão o 08, a transferência ou o emplacamento e se já foi entregue — sem valores nem data de entrega, para o assistente nunca confirmar um pagamento nem prometer uma data.",
    oQueToca: "Seña e fechamento",
    risco: "seguro",
    pacotes: ["vender"],
  },
  {
    name: "autoventa_cotizar_cuotas",
    category: "write",
    rotulo: "Cotizar as cuotas do financiamento",
    explicacao:
      "Calcula as parcelas de referência de um carro do estoque com o valor que o cliente quer financiar. Não diz se o crédito sai: isso é com o vendedor.",
    oQueToca: "Financiamento",
    risco: "atencao",
    // Fora do "vender" de propósito: é o padrão de todo agente novo. Nasce ligada
    // só onde a instalação ligou o cotizador (`capacidades-padrao.ts`). E fora do
    // "atender", que com as duas deixaria de caber no teto de quem o liga: mesma
    // saída do documento do negócio (`selecao-por-pacote.ts`).
    pacotes: ["reter"],
  },
  {
    name: "autoventa_precalificar",
    category: "write",
    rotulo: "Pedir a pré-qualificação do crédito",
    explicacao:
      "Pede ao cliente a autorização e o DNI, e deixa a consulta pronta para um vendedor fazer na financeira. Não diz se o crédito sai: o resultado é uma pessoa que carrega.",
    oQueToca: "Financiamento",
    risco: "atencao",
    pacotes: ["reter"],
  },
]);
