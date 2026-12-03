import { describe, expect, it } from "vitest";

import {
  CONSULTAS_ATE_DESISTIR_DE_ESPERAR,
  ESPERA_ZERADA,
  FALHAS_ATE_AVISAR,
  aposConsulta,
  aposFalha,
  travaDoPareamento,
  type ContagemDaEspera,
} from "./espera-do-pareamento";

function repetir(n: number, passo: (c: ContagemDaEspera) => ContagemDaEspera, de = ESPERA_ZERADA) {
  let c = de;
  for (let i = 0; i < n; i++) c = passo(c);
  return c;
}

describe("espera do pareamento", () => {
  it("STARTING sem fim vira trava depois do limite, e não antes", () => {
    const quase = repetir(CONSULTAS_ATE_DESISTIR_DE_ESPERAR - 1, (c) => aposConsulta(c, "STARTING"));
    expect(travaDoPareamento(quase)).toBeNull();
    expect(travaDoPareamento(aposConsulta(quase, "STARTING"))).toBe("sem_resposta");
  });

  it("estado desconhecido também conta como espera", () => {
    const c = repetir(CONSULTAS_ATE_DESISTIR_DE_ESPERAR, (x) => aposConsulta(x, "ALGO_NOVO"));
    expect(travaDoPareamento(c)).toBe("sem_resposta");
  });

  it.each(["SCAN_QR_CODE", "WORKING", "FAILED", "STOPPED"])("%s zera a espera", (status) => {
    const travado = repetir(CONSULTAS_ATE_DESISTIR_DE_ESPERAR, (c) => aposConsulta(c, "STARTING"));
    expect(travaDoPareamento(aposConsulta(travado, status))).toBeNull();
  });

  it("consulta que falha seguidamente avisa que o serviço não responde", () => {
    const c = repetir(FALHAS_ATE_AVISAR, aposFalha);
    expect(travaDoPareamento(c)).toBe("inalcancavel");
    // Voltou a responder: o aviso some sozinho.
    expect(travaDoPareamento(aposConsulta(c, "STARTING"))).toBeNull();
  });

  it("serviço fora do ar vence a espera longa: não oferece descartar no escuro", () => {
    const longa = repetir(CONSULTAS_ATE_DESISTIR_DE_ESPERAR, (c) => aposConsulta(c, "STARTING"));
    expect(travaDoPareamento(repetir(FALHAS_ATE_AVISAR, aposFalha, longa))).toBe("inalcancavel");
  });
});
