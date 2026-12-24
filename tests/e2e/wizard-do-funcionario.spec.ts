/**
 * O WIZARD, PELA TELA, DENTRO DO CI.
 *
 * A jornada de instalação fresca é a P0 da doutrina de QA deste projeto — é o
 * produto que se vende — e é a ÚNICA spec fora do gate, porque depende de WAHA,
 * Redis, Resend e Nuvemshop. O resultado é que o onboarding pôde apodrecer sem
 * nada ficar vermelho: foi assim que oito premissas mortas chegaram até aqui.
 *
 * Esta spec cobre o que dá para cobrir sem esses serviços — que é quase tudo:
 * o wizard inteiro, do login ao "Começar a usar". Fica de fora só o ensaio com
 * resposta de verdade, que precisa de chave de IA com saldo.
 *
 * ISOLAMENTO: cria a PRÓPRIA organização, com o próprio dono. O seed do CI
 * entrega a organização compartilhada já onboardada, e zerar o estado dela para
 * testar o wizard mandaria todas as specs seguintes para dentro do onboarding.
 *
 * FORK AUTOVENTA — o percurso aqui é o de `lib/onboarding/passos.ts` do fork:
 * negócio → telefone → treinar → ver atender → equipe. O passo do quadro
 * (`/onboarding/funil`) não existe: a organização nasce com o funil "Ventas"
 * (migration 9901) e quem quer mudá-lo vai a Configurações › Etapas do funil.
 * O destino dos quatro casos que moravam naquele passo:
 *
 *  - "o quadro chega montado", "coluna sem nome barra o salvar" e "salvar ensina
 *    o destino de cada coluna" → último `describe` deste arquivo, na tela de
 *    Configurações, sobre a organização que o wizard acabou de montar;
 *  - "dá para trocar por um modelo pronto" → REMOVIDO. Os modelos (clínica,
 *    loja, escritório) e a sugestão da IA só tinham porta naquele passo, e no
 *    fork nenhuma tela alcançável os oferece. A regra deles segue coberta em
 *    `lib/onboarding/proposta-de-funil.test.ts` e `sugerir-funil.test.ts`. Se o
 *    passo voltar a `existe: () => true`, este caso volta junto.
 */
import { randomUUID } from "node:crypto";

import { test, expect, type Page } from "./helpers/test";
import { createClient } from "@supabase/supabase-js";

const svc = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const SENHA = "WizardQa!2026#Deskcomm";
const NEGOCIO = "Agencia Los Andes";
const email = `wizard-${randomUUID().slice(0, 8)}@qa.local`;

let userId = "";
let orgId = "";

/**
 * O estado que o `install.sh` deixa: dono criado, organização com o nome
 * placeholder, provedor de IA escolhido no terminal, e `onboarded_at` nulo.
 */
test.beforeAll(async () => {
  const { data: criado, error: errUser } = await svc.auth.admin.createUser({
    email,
    password: SENHA,
    email_confirm: true,
  });
  if (errUser || !criado.user) throw errUser ?? new Error("sem usuário");
  userId = criado.user.id;

  const { data: org, error: errOrg } = await svc
    .from("organizations")
    .insert({
      slug: `minha-empresa-${randomUUID().slice(0, 8)}`,
      display_name: "Minha Empresa",
      legal_name: "Minha Empresa",
      status: "active",
      created_by: userId,
      settings: { llm: { provider: "anthropic" } },
    })
    .select("id")
    .single();
  if (errOrg || !org) throw errOrg ?? new Error("sem org");
  orgId = org.id as string;

  await svc.from("user_organizations").insert({
    organization_id: orgId,
    user_id: userId,
    role: "admin",
    accepted_at: new Date().toISOString(),
  });
});

test.afterAll(async () => {
  if (orgId) {
    await svc.from("ai_agent_runs").delete().eq("organization_id", orgId);
    await svc.from("ai_agent_versions").delete().eq("organization_id", orgId);
    await svc.from("ai_agents").delete().eq("organization_id", orgId);
    await svc.from("org_memory_pointers").delete().eq("organization_id", orgId);
    await svc.from("org_memory_versions").delete().eq("organization_id", orgId);
    await svc.from("crm_stages").delete().eq("organization_id", orgId);
    await svc.from("crm_pipelines").delete().eq("organization_id", orgId);
    await svc.from("user_organizations").delete().eq("organization_id", orgId);
  }
  if (userId) await svc.auth.admin.deleteUser(userId);
});

async function login(page: Page): Promise<void> {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(SENHA);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

test.describe.configure({ mode: "serial", timeout: 120_000 });

test.describe("o wizard monta um funcionário", () => {
  test("abre mostrando o que a instalação já trouxe, e não pede o nome de novo", async ({
    page,
  }) => {
    await login(page);
    await page.waitForURL(/\/onboarding\/welcome/, { timeout: 30_000 });

    // O passo 1 começa pelo que já existe — em vez de um formulário em branco.
    await expect(page.getByText(/já está de pé/i)).toBeVisible();

    // O instalador nunca pergunta o nome do negócio: a organização nasce
    // "Minha Empresa". Mandar isso como valor inicial obrigava a pessoa a
    // apagá-lo, e quem não percebia ficava com o placeholder para sempre.
    await expect(page.locator("#display_name")).toHaveValue("");
  });

  test("o aceite de termos leva a documentos que EXISTEM", async ({ page }) => {
    // O checkbox é obrigatório e linkava duas páginas que respondiam 404.
    for (const href of ["/legal/terms", "/legal/privacy"]) {
      const res = await page.request.get(href);
      expect(res.status(), href).toBe(200);
    }
  });

  test("o nome do negócio chega ao cabeçalho do passo seguinte", async ({ page }) => {
    await login(page);
    await page.waitForURL(/\/onboarding\/welcome/, { timeout: 30_000 });

    await page.locator("#display_name").fill(NEGOCIO);
    // Fork AutoVenta: o que a agência vende é obrigatório. Sem o rádio marcado o
    // navegador barra o envio e a pessoa fica no passo 1. "Usados" se escreve
    // igual em português e em espanhol; `exact` para não casar "0km e usados".
    await page.getByRole("radio", { name: "Usados", exact: true }).check();
    await page.locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /^continuar$/i }).click();
    // Fork AutoVenta: el paso "Tu marca" va acá y se puede dejar para después.
    await page.waitForURL(/\/onboarding\/marca/, { timeout: 30_000 });
    await page.getByTestId("marca-saltear").click();
    await page.waitForURL(/\/onboarding\/connect-whatsapp/, { timeout: 30_000 });

    // O layout do wizard é compartilhado entre os passos e não re-renderizava:
    // o cabeçalho seguia dizendo "Minha Empresa" o onboarding inteiro, mesmo
    // com o banco já gravado.
    // `.first()`: há dois <header> na página — o do wizard (com a marca e o
    // nome do negócio) e o do passo. O do layout é o que congelava.
    const cabecalho = page.locator("header").first();
    await expect(cabecalho).toContainText(NEGOCIO);
    await expect(cabecalho).not.toContainText("Minha Empresa");
  });

  test("o passo do telefone pergunta COMO se conecta antes de assumir o código", async ({
    page,
  }) => {
    await login(page);
    await page.waitForURL(/\/onboarding\/connect-whatsapp/, { timeout: 30_000 });

    // As três formas que o produto realmente suporta — as mesmas da tela de
    // Conexões. Antes, o wizard oferecia uma e nem perguntava: a sessão do
    // canal por código subia sozinha na montagem da tela.
    await expect(page.getByTestId("forma-qr")).toBeVisible();
    await expect(page.getByTestId("forma-oficial")).toBeVisible();
    await expect(page.getByTestId("forma-parceiro")).toBeVisible();

    // Nenhuma escolha feita: o código não pode estar na tela ainda.
    await expect(page.locator('img[src*="/whatsapp/qr"]')).toHaveCount(0);

    // A cópia visível fala a língua de quem vende, nunca a do transporte.
    const corpo = page.locator("body");
    await expect(corpo).not.toContainText(/provider/i);
    await expect(corpo).not.toContainText(/channel_session/i);

    // Escolher a conta oficial leva ao formulário dela, e dá para voltar —
    // escolher errado não pode ser uma porta que tranca.
    await page.getByTestId("forma-oficial").locator("input").click();
    await expect(page.getByTestId("canal-oficial-root")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("voltar-para-escolha").click();
    await expect(page.getByTestId("forma-qr")).toBeVisible();

    // NÃO avança: a spec é serial e o caso seguinte começa neste mesmo passo.
    // A escolha vive em memória e não é gravada, então voltar aqui não deixa
    // rastro — se deixasse, o passo já contaria como cumprido.
  });

  test("o passo do telefone não expõe identificador interno nem enum", async ({ page }) => {
    await login(page);
    await page.waitForURL(/\/onboarding\/connect-whatsapp/, { timeout: 30_000 });

    const corpo = page.locator("body");
    // Mostrava "Sessão: org_f3d61bc0" e "Status: INIT".
    await expect(corpo).not.toContainText(/Sessão:/i);
    await expect(corpo).not.toContainText(/Status:\s*(INIT|STARTING|SCAN_QR_CODE|WORKING)/);
    // E nunca mais manda rodar Docker nem aponta para um menu que não existe.
    await expect(corpo).not.toContainText(/docker compose/i);
    await expect(corpo).not.toContainText(/Configurações → Canais/i);

    await page.getByRole("button", { name: /pular por enquanto/i }).click();
    await page.waitForURL(/\/onboarding\/setup-ai/, { timeout: 30_000 });
  });

  test("treinar mostra o cérebro dele — e sem chave não é um beco", async ({ page }) => {
    // Vale nos dois mundos pela mesma razão do caso do quadro (ver lá): no CI
    // não há chave de provedor e o bloco vira o formulário para colar uma; na
    // máquina de quem desenvolve, `next start` carrega o `.env.local` e ele vira
    // o veredito sobre a chave que existe.
    //
    // O que NÃO varia: a tela nunca deixa a pessoa sabendo que falta a chave sem
    // dizer o que fazer. Antes o passo 1 escrevia "Falta a chave da inteligência
    // artificial" e o assunto morria ali — diagnóstico certo, saída nenhuma.
    await login(page);
    await page.waitForURL(/\/onboarding\/setup-ai/, { timeout: 30_000 });

    const corpo = page.locator("body");
    await expect(corpo).toContainText(/cérebro/i);

    const semChave = await page.locator("#api_key_da_ia").count();
    if (semChave > 0) {
      // O beco vira saída: o campo está aqui, no passo em que a chave importa.
      await expect(page.locator("#provedor_da_ia")).toBeVisible();
      await expect(page.getByRole("button", { name: /guardar a chave/i })).toBeDisabled();
      await expect(corpo).toContainText(/guardada cifrada/i);
    } else {
      // Com chave, o passo DIZ qual é e confere o crédito — "validada" nunca
      // significou "funciona": o validador bate num endpoint de listagem, que
      // responde 200 com a conta zerada.
      await expect(corpo).toContainText(
        /Conferindo se a chave tem crédito|Testei agora|não passou|Não consegui testar/i,
      );
    }
  });

  test("treinar: pede as regras da casa e mostra o que ele já sabe fazer", async ({ page }) => {
    await login(page);
    await page.waitForURL(/\/onboarding\/setup-ai/, { timeout: 30_000 });

    await expect(page.getByRole("heading", { name: /treine seu funcionário/i })).toBeVisible();
    // As duas listas que não pedem configuração nenhuma.
    await expect(page.getByText(/ele já vem sabendo/i)).toBeVisible();
    await expect(page.getByText(/e nunca vai fazer/i)).toBeVisible();

    await page.locator("#name").fill("Bia");
    await page.locator("#regras_da_casa").fill("Horário: 8h às 18h. Nunca prometa desconto.");
    await page.getByRole("button", { name: /criar e continuar/i }).click();

    // ⚠️ DOIS DESFECHOS LEGÍTIMOS, e o teste tem de aceitar os dois — foi aqui
    // que ele reprovou no CI depois de passar em toda máquina com chave.
    //
    // COM chave (a máquina de quem desenvolve, onde `next start` carrega o
    // `.env.local`): o agente é publicado e o wizard avança para "Ver ele
    // atender" — no fork, o passo seguinte a treinar (`lib/onboarding/passos.ts`).
    //
    // SEM chave (o CI, e toda instalação que ainda não configurou provedor): o
    // atendente é criado como RASCUNHO e o wizard PARA para dizer isso. Avançar
    // calado deixaria a pessoa achar que o funcionário está no ar. O que se
    // cobra aqui é que a tela explique E ofereça saída — sem o botão, o passo
    // vira um beco, que foi o defeito que esta reprovação revelou.
    const avancou = await page
      .waitForURL(/\/onboarding\/testar/, { timeout: 30_000 })
      .then(() => true)
      .catch(() => false);

    if (!avancou) {
      // O que se cobra NÃO é qual causa impediu a publicação — são três (sem
      // canal, sem modelo no catálogo, sem chave) e a instalação decide qual
      // aparece. O que vale para todas: o passo não avança calado, diz que o
      // atendente ficou RASCUNHO, e oferece seguir. Amarrar a asserção a uma
      // frase de causa faria o teste reprovar quando a instalação tivesse a
      // outra — sobre uma tela igualmente correta.
      await expect(page.getByRole("alert").first()).toContainText(/rascunho/i);
      await page.getByRole("button", { name: /continuar sem publicar/i }).click();
      await page.waitForURL(/\/onboarding\/testar/, { timeout: 30_000 });
    }

    // O passo do quadro não é oferecido no fork, e o indicador não pode anunciar
    // uma tela que a pessoa nunca vai encontrar.
    const indicador = page.getByLabel("onboarding steps");
    await expect(indicador).toContainText("Ver ele atender");
    await expect(indicador).not.toContainText("Onde ele organiza");
  });

  test("as regras da casa viraram memória da organização, não prompt do agente", async () => {
    const { data: mem } = await svc
      .from("org_memory_versions")
      .select("content")
      .eq("organization_id", orgId)
      .limit(1)
      .maybeSingle();
    // A MEMÓRIA É GRAVADA EM QUALQUER DESFECHO, e é o ponto principal: ela vale
    // para a organização, não para este agente, então nasce mesmo quando a
    // publicação não acontece. Se dependesse da chave, quem instalou sem
    // provedor perderia o que escreveu.
    expect(mem?.content).toContain("Nunca prometa desconto");

    // O agente EXISTE sempre; o que depende da chave é a VERSÃO publicada.
    const { data: agente } = await svc
      .from("ai_agents")
      .select("kind, system_prompt")
      .eq("organization_id", orgId)
      .limit(1)
      .maybeSingle();
    expect(agente?.kind, "nasce no formato atual, não no rag_bot legado").toBe("mcp_agent");
    // As regras não entram no prompt DELE: a segunda contratação nasceria sem elas.
    expect(agente?.system_prompt).not.toContain("Nunca prometa desconto");

    const { data: versao } = await svc
      .from("ai_agent_versions")
      .select("system_prompt, provider, tool_ids, pipeline_ids")
      .eq("organization_id", orgId)
      .limit(1)
      .maybeSingle();

    if (!versao) {
      // Sem chave de IA (o caso do CI e de toda instalação que ainda não
      // configurou provedor) a versão NÃO é criada de propósito: publicar
      // apontando para uma chave inexistente entregaria um funcionário "no ar"
      // que erra em toda mensagem. Ausência aqui é a decisão certa, não falha.
      return;
    }

    expect(versao.system_prompt).not.toContain("Nunca prometa desconto");
    // Publicou: então nasceu podendo mexer no CRM, com o provedor da instalação.
    expect(versao.provider).toBe("anthropic");
    expect((versao.tool_ids as string[])?.length ?? 0).toBeGreaterThan(0);
  });

  test("o wizard termina apresentando o sistema, e o resumo não acusa passo inexistente", async ({
    page,
  }) => {
    await login(page);
    await page.waitForURL(/\/onboarding\/testar/, { timeout: 30_000 });
    await page.getByRole("button", { name: /^continuar$/i }).click();

    await page.waitForURL(/\/onboarding\/invite-team/, { timeout: 30_000 });
    await page.getByRole("button", { name: /pular por enquanto/i }).click();
    await page.waitForURL(/\/onboarding\/done/, { timeout: 30_000 });

    // O tour: as peças apresentadas pelo que fazem.
    await expect(page.getByText(/o que mais tem aqui/i)).toBeVisible();
    await expect(page.getByText(/voltar a falar com quem sumiu/i)).toBeVisible();

    // A integração de loja vem desligada: o passo não existe nesta instalação,
    // e o resumo listava "Loja Nuvemshop (pulado)" — acusando a pessoa de não
    // fazer o que ninguém lhe ofereceu.
    await expect(page.locator("body")).not.toContainText(/Nuvemshop/i);

    await page.getByRole("button", { name: /começar a usar/i }).click();
    await page.waitForURL(/\/app\//, { timeout: 30_000 });

    const { data: org } = await svc
      .from("organizations")
      .select("onboarded_at, display_name")
      .eq("id", orgId)
      .maybeSingle();
    expect(org?.onboarded_at).toBeTruthy();
    expect(org?.display_name).toBe(NEGOCIO);
  });
});

/**
 * O QUADRO, ONDE ELE VIVE NO FORK — Configurações › Etapas do funil.
 *
 * Mesma organização, já com o wizard concluído: é a sequência real do dono, que
 * termina o cadastro e encontra o "Ventas" pronto. Os casos vieram do passo
 * `/onboarding/funil` (ver o cabeçalho) e guardam as mesmas promessas.
 */
test.describe("o quadro da agência, em Configurações", () => {
  const ETAPAS_DE_FABRICA = [
    "Consulta nueva",
    "Respondida",
    "Calificando",
    "Visita agendada",
    "Tasación y negociación",
    "Señado",
    "Vendido",
    "Perdido",
  ];
  const ETAPA_NOVA = "Financiación";

  async function abrirEtapas(page: Page): Promise<void> {
    await login(page);
    await page.waitForURL(/\/app\//, { timeout: 30_000 });
    await page.goto("/app/settings/tenant/pipelines");
    await expect(nomesNaTela(page).first()).toBeVisible({ timeout: 20_000 });
  }

  /** O nome de cada coluna é um campo editável: o que vale é o VALOR dele. */
  function nomesNaTela(page: Page) {
    return page.getByRole("textbox", { name: /^Nome da etapa «/ });
  }

  async function lerNomes(page: Page): Promise<string[]> {
    return nomesNaTela(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  }

  async function etapasDoPadrao() {
    const { data: funil } = await svc
      .from("crm_pipelines")
      .select("id, name")
      .eq("organization_id", orgId)
      .eq("is_default", true)
      .single();
    const { data: etapas } = await svc
      .from("crm_stages")
      .select("name, agent_stage_hint, is_won, is_lost")
      .eq("organization_id", orgId)
      .eq("pipeline_id", funil!.id)
      .eq("is_archived", false)
      .order("position");
    return { nome: String(funil!.name), etapas: etapas ?? [] };
  }

  test("o quadro chega montado, com o destino de cada coluna à vista", async ({ page }) => {
    await abrirEtapas(page);

    // O dono não montou nada e o quadro é de concessionária, não de e-commerce.
    expect(await lerNomes(page)).toEqual(ETAPAS_DE_FABRICA);
    await expect(page.locator("body")).not.toContainText(/Carrinho abandonado|Em separação/);

    // A metade invisível: sem destino, o assistente tem o funil no escopo e não
    // sabe o que significa nenhuma coluna.
    const destino: Record<string, string> = {
      new: "Consulta nueva",
      contacted: "Respondida",
      qualifying: "Calificando",
      qualified: "Visita agendada",
      negotiating: "Tasación y negociación",
      won: "Vendido",
      lost: "Perdido",
    };
    for (const [passo, etapa] of Object.entries(destino)) {
      await expect(page.getByTestId(`etapa-${passo}`), passo).toHaveText(etapa);
    }
  });

  test("coluna sem nome não é criada; com nome, entra no fim do quadro", async ({ page }) => {
    await abrirEtapas(page);

    await page.getByTestId("nova-etapa").click();
    const criar = page.getByTestId("nova-etapa-criar");
    await expect(criar).toBeDisabled();
    // Só espaços é o mesmo que vazio: a coluna em branco não pode ir ao banco.
    await page.getByTestId("nova-etapa-nome").fill("   ");
    await expect(criar).toBeDisabled();

    await page.getByTestId("nova-etapa-nome").fill(ETAPA_NOVA);
    await criar.click();
    await expect.poll(() => lerNomes(page)).toEqual([...ETAPAS_DE_FABRICA, ETAPA_NOVA]);

    const { etapas } = await etapasDoPadrao();
    expect(etapas.map((e) => String(e.name))).toEqual([...ETAPAS_DE_FABRICA, ETAPA_NOVA]);
  });

  test("salvar as escolhas ENSINA o destino novo, sem desfazer ganho e perda", async ({ page }) => {
    await abrirEtapas(page);

    await page.getByTestId("etapa-negotiating").click();
    await page.getByRole("option", { name: ETAPA_NOVA, exact: true }).click();
    await page.getByTestId("salvar-mapeamento").click();
    await expect(page.getByText("Escolhas salvas.")).toBeVisible();

    const { nome, etapas } = await etapasDoPadrao();
    expect(nome).toBe("Ventas");
    const destinoDe = new Map(etapas.map((e) => [String(e.name), e.agent_stage_hint]));
    expect(destinoDe.get(ETAPA_NOVA)).toBe("negotiating");
    expect(destinoDe.get("Tasación y negociación")).toBeNull();
    expect(etapas.filter((e) => e.agent_stage_hint !== null)).toHaveLength(7);

    // Uma de ganho e uma de perda, e o destino delas COERENTE com a marcação —
    // é o que o CHECK `crm_stages_hint_coerente_com_won_lost` cobra.
    expect(etapas.filter((e) => e.is_won)).toHaveLength(1);
    expect(etapas.filter((e) => e.is_lost)).toHaveLength(1);
    for (const e of etapas) {
      expect(e.is_won, String(e.name)).toBe(e.agent_stage_hint === "won");
      expect(e.is_lost, String(e.name)).toBe(e.agent_stage_hint === "lost");
    }
  });
});
