import { describe, expect, it, vi } from "vitest";

import { PROMPT_TEMPLATES } from "@/lib/schemas/onboarding";

import { promptDeConcesionaria, TONOS_DE_CONCESIONARIA } from "./prompt-de-concesionaria";

const base = { negocio: "Autos del Valle", tono: "ecommerce_friendly" as const };

describe("o prompt de concessionária (fork AutoVenta, etapa 1)", () => {
  it("resolve todas as variáveis com o que o onboarding recolhe", () => {
    for (const tono of PROMPT_TEMPLATES) {
      const prompt = promptDeConcesionaria({ ...base, tono, queVende: "Venta de 0km y usados" });
      expect(prompt).not.toMatch(/\{\{|\}\}/);
      expect(prompt).toContain("Autos del Valle, una agencia de autos de Neuquén.");
      expect(prompt).toContain(" La agencia se dedica a venta de 0km y usados.");
      expect(prompt).toContain(TONOS_DE_CONCESIONARIA[tono]);
    }
  });

  it("sem o que o negócio faz, a frase some em vez de ficar pela metade", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("una agencia de autos de Neuquén.\nTu trabajo");
    expect(prompt).not.toContain("se dedica a");
  });

  it("a província do primeiro passo entra no lugar de Neuquén", () => {
    const prompt = promptDeConcesionaria({ ...base, provincia: "Córdoba", queVende: "la venta de autos 0km" });
    expect(prompt).toContain("Autos del Valle, una agencia de autos de Córdoba. La agencia se dedica a la venta de autos 0km.");
    expect(prompt).not.toContain("{{provincia}}");
  });

  it("província em branco cai em Neuquén", () => {
    expect(promptDeConcesionaria({ ...base, provincia: "  " })).toContain("una agencia de autos de Neuquén.");
  });

  it("nome com `$` não vira padrão de substituição", () => {
    expect(promptDeConcesionaria({ ...base, negocio: "Autos $& Co" })).toContain("Autos $& Co, una agencia");
  });

  it("mantém os limites firmes", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("Nunca des un precio que no salga del catálogo");
    expect(prompt).toContain("no le des el precio y pasá la conversación a un vendedor");
    expect(prompt).toContain("No le digas que no la pueden conseguir.");
    expect(prompt).toContain("No informes tasas, cuotas");
    expect(prompt).toContain("Nunca digas que un crédito está aprobado");
  });

  it("trata o ambíguo e o fora de tema, com um exemplo de cada", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("## Mensajes ambiguos, incompletos o fuera de tema");
    expect(prompt).toContain("Ejemplo 1, lead claro");
    expect(prompt).toContain("Ejemplo 2, unidad cargada en el catálogo");
    expect(prompt).toContain("Ejemplo 3, unidad que no está cargada");
    expect(prompt).toContain("Ejemplo 4, lead ambiguo");
    expect(prompt).toContain("Ejemplo 5, fuera de tema");
  });

  it("etapa 2: usa o catálogo, e segue sem financiamento", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("buscala en el catálogo antes de responder");
    expect(prompt).toContain("No tenés las condiciones de financiación. Por eso:");
    expect(prompt).not.toContain("la agenda de visitas");
  });

  it("F0: agenda a visita na agenda própria, com o título = a unidade, e nunca test drive", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("## Visitas a la agencia");
    expect(prompt).toContain("crm_find_free_slots, en el atendimiento visita-a-la-agencia");
    expect(prompt).toContain("Nunca ofrezcas un horario que no te haya devuelto la agenda.");
    expect(prompt).toContain("agendá con crm_book_appointment, con el título igual a la unidad");
    expect(prompt).toContain("Decí que la visita quedó agendada solo si crm_book_appointment lo confirmó.");
    expect(prompt).toContain("guardalo con crm_propose_contact_field");
    expect(prompt).toContain("No ofrezcas ni agendes test drives.");
    // Fora a regra que proíbe, nenhuma linha oferece ou agenda test drive.
    const comTestDrive = prompt.split("\n").filter((l) => /test drive/i.test(l));
    expect(comTestDrive).toEqual([
      "- No ofrezcas ni agendes test drives. Si la persona lo pide, decile que eso lo ven en la agencia cuando venga, y seguí con la visita.",
    ]);
    expect(prompt).not.toContain("No confirmes visitas");
  });

  it("F0: anota o auto de interés e a forma de pago, que vão no aviso da agência", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("anotalo en la operación con crm_update_lead, en auto_de_interes");
    expect(prompt).toContain("Anotalo en forma_de_pago.");
  });

  it("etapa 3: o usado vai para os campos, e o valor só sai de uma tasação vigente", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("## Usado en parte de pago");
    expect(prompt).toContain("en los campos que empiezan con usado_");
    expect(prompt).toContain("consultá la tasación con autoventa_ver_tasacion");
    expect(prompt).toContain("pedila con autoventa_pedir_tasacion");
    expect(prompt).toContain("no des ningún número, ni aproximado ni en rango");
    expect(prompt).toContain("Ejemplo 6, usado con tasación vigente");
    // A frase antiga mandava NUNCA falar valor; agora há um valor que pode ser dito.
    expect(prompt).not.toContain("No le pongas valor al usado de la persona, porque");
  });

  it("etapa 3, parte 2: consulta a seña, nunca a registra e nunca promete entrega", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("## Seña, papeles y entrega");
    expect(prompt).toContain("La seña la registra siempre una persona del equipo, nunca vos.");
    expect(prompt).toContain("consultá autoventa_ver_cierre");
    expect(prompt).toContain("Nunca prometas ni estimes una fecha de entrega");
    expect(prompt).toContain("- pregunta cuándo le entregan el auto;");
    expect(prompt).toContain("Ejemplo 7, seña registrada y papeles en trámite");
  });

  it("estilo de WhatsApp: os exemplos não abrem com exclamação nem recitam a ficha", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("Saludás solo en el primer mensaje y sin exclamación");
    expect(prompt).toContain("No ofrezcas tres opciones en la misma pregunta");
    expect(prompt).toContain("No recites la ficha entera.");
    expect(prompt).toContain("Ejemplo 8, el mismo mensaje dicho como folleto y dicho como persona");
    // O que o agente diz nos exemplos ("Vos:" e "Así sí:") não abre com ¡ nem usa frase de manual.
    const falas = prompt.split("\n").filter((l) => /^(Vos|Así sí): /.test(l));
    expect(falas.length).toBeGreaterThan(10);
    expect(prompt).toContain('No arranques los mensajes con "mirá".');
    expect(prompt).toContain("Hablás como parte de la agencia, en primera persona");
    for (const fala of falas) {
      expect(fala).not.toMatch(/^(Vos|Así sí): ¡/);
      // Lo que dice el agente no rompe la idea de que habla con alguien de la agencia.
      expect(fala).not.toMatch(/cargad|catálogo|\bstock\b|un vendedor|tu vendedor|^(Vos|Así sí): mirá/i);
      expect(fala).not.toMatch(/te ayudo con lo que necesites|con gusto|excelente elección|quedo a disposición/i);
    }
  });

  it("passar a conversa é usar a ferramenta, e financiamento passa no mesmo turno", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("Pasar la conversación es usar la herramienta request_human_handoff.");
    expect(prompt).toContain("pasá la conversación en ese mismo turno, aunque todavía te falten datos");
    expect(prompt).toContain("Ejemplo 9, pregunta por la financiación");
  });

  it("com o cotizador ligado, as parcelas e a autorização saem das ferramentas", () => {
    const prompt = promptDeConcesionaria({ ...base, cotizaCuotas: true });
    expect(prompt).not.toMatch(/\{\{|\}\}/);
    expect(prompt).toContain("Los números de la financiación salen siempre de una herramienta");
    expect(prompt).toContain("sin sumar, restar ni convertir vos");
    expect(prompt).toContain("mandalo tal cual, completo y en un solo mensaje");
    expect(prompt).toContain("No le pidas el DNI ni datos personales con tus palabras");
    expect(prompt).toContain("Nunca digas que un crédito está aprobado");
    expect(prompt).toContain("no quedó pendiente una pregunta por cuotas");
    expect(prompt).not.toContain("No tenés las condiciones de financiación");
    expect(prompt).not.toContain("—");
    expect(promptDeConcesionaria(base)).not.toMatch(/autoventa_cotizar|autoventa_precalificar/);
  });

  it("orçamento curto busca no catálogo, e quem trata de usted recebe usted", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).toContain("buscá en el catálogo antes de contestarle qué le alcanza");
    expect(prompt).toContain("le hablás de usted en toda la charla");
  });

  it("não usa travessão nem tuteio", () => {
    const prompt = promptDeConcesionaria(base);
    expect(prompt).not.toContain("—");
    expect(prompt).not.toMatch(/(?<!\p{L})(?:puedes|tienes|quieres|eres|tú|contigo)(?!\p{L})/iu);
  });
});

describe("o catálogo que o prompt cita existe no agente do onboarding", () => {
  it("a busca do catálogo nasce ligada (pacote `vender`)", async () => {
    const { capacidadesPadraoDoOnboarding } = await import("@/lib/ai/agents/capacidades-padrao");
    expect(capacidadesPadraoDoOnboarding()).toContain("crm_search_products");
  });

  it("as duas ferramentas da tasação nascem ligadas, e quem atualiza o lead também", async () => {
    const { capacidadesPadraoDoOnboarding } = await import("@/lib/ai/agents/capacidades-padrao");
    const ligadas = capacidadesPadraoDoOnboarding();
    expect(ligadas).toContain("autoventa_ver_tasacion");
    expect(ligadas).toContain("autoventa_pedir_tasacion");
    expect(ligadas).toContain("crm_update_lead");
  });
  it("o cotizador e a precalificação nascem ligados só com o cotizador da instalação", async () => {
    const { capacidadesPadraoDoOnboarding } = await import("@/lib/ai/agents/capacidades-padrao");
    const financiacion = ["autoventa_cotizar_cuotas", "autoventa_precalificar"];
    vi.stubEnv("AUTOVENTA_COTIZADOR", "");
    expect(capacidadesPadraoDoOnboarding().filter((id) => financiacion.includes(id))).toEqual([]);
    vi.stubEnv("AUTOVENTA_COTIZADOR", "decreditos");
    expect(capacidadesPadraoDoOnboarding()).toEqual(expect.arrayContaining(financiacion));
    vi.unstubAllEnvs();
  });

  it("F0: a agenda que o prompt cita nasce ligada", async () => {
    const { capacidadesPadraoDoOnboarding } = await import("@/lib/ai/agents/capacidades-padrao");
    const ligadas = capacidadesPadraoDoOnboarding();
    for (const nome of ["crm_find_free_slots", "crm_book_appointment", "crm_list_appointments", "crm_reschedule_appointment", "crm_propose_contact_field"]) {
      expect(ligadas).toContain(nome);
    }
  });

  it("a consulta da seña nasce ligada, e nenhuma ferramenta registra seña", async () => {
    const { capacidadesPadraoDoOnboarding } = await import("@/lib/ai/agents/capacidades-padrao");
    const { allTools } = await import("@/lib/mcp/tools");
    expect(capacidadesPadraoDoOnboarding()).toContain("autoventa_ver_cierre");
    const daSena = allTools.filter((t) => /sena|cierre/.test(t.name));
    expect(daSena.map((t) => [t.name, t.category])).toEqual([["autoventa_ver_cierre", "read"]]);
  });
});
