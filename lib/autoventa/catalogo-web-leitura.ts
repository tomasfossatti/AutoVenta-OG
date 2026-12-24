/**
 * A leitura do catálogo web — fork AutoVenta (migration 9910).
 *
 * Duas portas, com fontes de confiança diferentes:
 *
 *   - a TELA do catálogo lê e grava a chave pela sessão do gerente
 *     (`lerConfiguracao`, `guardarConfiguracao`), e a RLS cobra o papel;
 *   - a PÁGINA PÚBLICA não tem sessão. Ela lê por service role, e a organização
 *     sai só do slug do caminho, resolvido aqui (`catalogoPublicoDoSlug`), com
 *     `habilitado` exigido. Toda consulta seguinte filtra `organization_id`
 *     por essa organização resolvida, nunca por entrada do visitante.
 *
 * O que a página mostra é o que o agente oferece: produto `ativo` com ficha de
 * veículo em `disponible` (`lib/mcp/tools/comercio.ts`, `temEstoque`). Produto
 * sem ficha (acessório, serviço) não entra: a página é de autos.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { BUCKET_DAS_FOTOS, fotoPertenceAoProduto } from "@/lib/catalogo/fotos";
import { COLUNAS_DA_FICHA, type FichaGuardada } from "@/lib/catalogo/vehiculo";
import { normalizarHex } from "@/lib/branding/rampa";
import { logger } from "@/lib/logger";

import {
  chegouHaPouco,
  CONFIGURACAO_PADRAO,
  FORMA_DO_SLUG,
  precoPublico,
  unidadesParecidas,
  type ConfiguracaoDoCatalogoWeb,
  type UnidadePublica,
} from "./catalogo-web";
import { BLANCO, COLORES_NEUTROS, type ColoresDeMarca } from "./colores-del-logo";
import { leerFicha, type FichaLeida } from "./ficha";

const COLUNAS_DA_CONFIGURACAO = "habilitado, whatsapp, mostrar_precio";

/** Uma agência chica tem dezenas de unidades; o teto protege a página, não a agência. */
export const TETO_DE_UNIDADES = 300;

/** A assinatura das fotos dura o mesmo que na tela do catálogo. */
const VALIDADE_DAS_FOTOS_S = 3600;

// ─── A tela (sessão do gerente) ──────────────────────────────────────────────

export async function lerConfiguracao(
  supabase: SupabaseClient,
  organizationId: string,
): Promise<ConfiguracaoDoCatalogoWeb> {
  const { data, error } = await supabase
    .from("autoventa_catalogo_web")
    .select(COLUNAS_DA_CONFIGURACAO)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw new Error(`ler_catalogo_web_falhou: ${error.message}`);
  return data ? (data as ConfiguracaoDoCatalogoWeb) : { ...CONFIGURACAO_PADRAO };
}

export async function guardarConfiguracao(
  supabase: SupabaseClient,
  organizationId: string,
  userId: string | null,
  config: ConfiguracaoDoCatalogoWeb,
): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  const { error } = await supabase.from("autoventa_catalogo_web").upsert(
    {
      organization_id: organizationId,
      habilitado: config.habilitado,
      whatsapp: config.whatsapp,
      mostrar_precio: config.mostrar_precio,
      updated_by_user_id: userId,
    },
    { onConflict: "organization_id" },
  );
  return error ? { ok: false, mensagem: error.message } : { ok: true };
}

/**
 * O número sugerido para o botão: o do WhatsApp conectado da organização. É só
 * sugestão na tarjeta, o dono confirma; uma agência atende por um número e
 * conecta outro com frequência.
 */
export async function numeroSugerido(supabase: SupabaseClient, organizationId: string): Promise<string | null> {
  const { data } = await supabase
    .from("channel_sessions")
    .select("phone_number")
    .eq("organization_id", organizationId)
    .eq("status", "WORKING")
    .not("phone_number", "is", null)
    .limit(1)
    .maybeSingle();
  const numero = (data as { phone_number?: string | null } | null)?.phone_number ?? null;
  const digitos = numero ? numero.replace(/\D/g, "") : "";
  return digitos.length >= 8 && digitos.length <= 15 ? digitos : null;
}

// ─── A página pública (service role) ─────────────────────────────────────────

/** A marca e os dados da agência que a página mostra. O que falta não aparece. */
export interface AgenciaDoCatalogo {
  logoUrl: string | null;
  colores: ColoresDeMarca;
  direccion: string | null;
  horarios: string | null;
  instagram: string | null;
  financia: boolean;
  tomaUsados: boolean;
  garantiaEscrita: boolean;
}

/**
 * Da ficha da agência para a página. Uma ficha ilegível não derruba o catálogo:
 * a página sai com as cores neutras e sem os dados, e o motivo fica no registro.
 */
export function agenciaDaFicha(leida: FichaLeida): AgenciaDoCatalogo {
  if (!leida.ok) {
    return {
      logoUrl: null, colores: COLORES_NEUTROS, direccion: null, horarios: null,
      instagram: null, financia: false, tomaUsados: false, garantiaEscrita: false,
    };
  }
  const { ficha, marcaDelSistema } = leida;
  const principal = marcaDelSistema.colorPrincipal ?? COLORES_NEUTROS.principal;
  return {
    logoUrl: marcaDelSistema.logoUrl,
    colores: {
      fondo: normalizarHex(ficha.marca.color_fondo ?? BLANCO),
      principal: normalizarHex(principal),
      detalle: normalizarHex(ficha.marca.color_acento ?? principal),
    },
    direccion: ficha.negocio.direccion ?? null,
    horarios: ficha.negocio.horarios ?? null,
    instagram: ficha.canales.instagram ?? null,
    financia: ficha.negocio.financia === true,
    tomaUsados: ficha.negocio.toma_usados === true,
    garantiaEscrita: ficha.negocio.garantia_escrita === true,
  };
}

export interface CatalogoPublico {
  organizationId: string;
  slug: string;
  nome: string;
  locale: string;
  config: ConfiguracaoDoCatalogoWeb;
  agencia: AgenciaDoCatalogo;
}

/**
 * A agência do caminho, só se ela publicou. Slug fora da forma, organização
 * inexistente, suspensa ou com a chave desligada dão no mesmo `null`: a página
 * responde 404 igual para todos, sem dizer qual agência existe.
 */
export async function catalogoPublicoDoSlug(admin: SupabaseClient, slug: string): Promise<CatalogoPublico | null> {
  if (!FORMA_DO_SLUG.test(slug)) return null;
  const { data: org, error } = await admin
    .from("organizations")
    .select("id, slug, display_name, locale, status")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`ler_organizacao_falhou: ${error.message}`);
  const linha = org as { id: string; slug: string; display_name: string; locale: string; status: string | null } | null;
  if (!linha || (linha.status && linha.status !== "active")) return null;

  const { data: config, error: erroDaConfig } = await admin
    .from("autoventa_catalogo_web")
    .select(COLUNAS_DA_CONFIGURACAO)
    .eq("organization_id", linha.id)
    .maybeSingle();
  if (erroDaConfig) throw new Error(`ler_catalogo_web_falhou: ${erroDaConfig.message}`);
  const c = config as ConfiguracaoDoCatalogoWeb | null;
  if (!c?.habilitado) return null;

  const leida = await leerFicha(admin, linha.id);
  if (!leida.ok) logger.warn("[catalogo-web] a ficha da agência não pôde ser lida", { organizationId: linha.id, motivo: leida.error.mensaje });

  return {
    organizationId: linha.id,
    slug: linha.slug,
    nome: linha.display_name,
    locale: linha.locale,
    config: c,
    agencia: agenciaDaFicha(leida),
  };
}

interface LinhaDoProduto {
  id: string;
  nome: string;
  descricao: string | null;
  marca: string | null;
  preco_cents: number;
  moeda: string;
  fotos: string[] | null;
  created_at: string;
}

const COLUNAS_DO_PRODUTO_PUBLICO = "id, nome, descricao, marca, preco_cents, moeda, fotos, created_at";

async function assinarFotos(
  admin: SupabaseClient,
  organizationId: string,
  produtos: readonly LinhaDoProduto[],
  soCapa: boolean,
): Promise<Map<string, string>> {
  // Só caminho que é DO produto: a assinatura é por service role, e a coluna
  // `fotos` é gravável pela tela (mesma guarda de `app/app/products/page.tsx`).
  const caminhos = produtos.flatMap((p) =>
    (p.fotos ?? []).filter((c) => fotoPertenceAoProduto(c, organizationId, p.id)).slice(0, soCapa ? 1 : undefined),
  );
  const urls = new Map<string, string>();
  if (caminhos.length === 0) return urls;
  const { data } = await admin.storage.from(BUCKET_DAS_FOTOS).createSignedUrls(caminhos, VALIDADE_DAS_FOTOS_S);
  for (const a of data ?? []) if (a.path && a.signedUrl) urls.set(a.path, a.signedUrl);
  return urls;
}

function montarUnidade(
  produto: LinhaDoProduto,
  ficha: FichaGuardada,
  config: ConfiguracaoDoCatalogoWeb,
  urls: Map<string, string>,
): UnidadePublica {
  return {
    id: produto.id,
    nome: produto.nome,
    descricao: produto.descricao,
    marca: produto.marca,
    preco_cents: precoPublico(produto.preco_cents, config.mostrar_precio),
    moeda: produto.moeda,
    tipo_de_precio: ficha.tipo_de_precio,
    condicion: ficha.condicion,
    modelo: ficha.modelo,
    version: ficha.version,
    anio: ficha.anio,
    kilometros: ficha.kilometros,
    combustible: ficha.combustible,
    transmision: ficha.transmision,
    color: ficha.color,
    fotos: (produto.fotos ?? []).map((c) => urls.get(c)).filter((u): u is string => Boolean(u)),
    total_de_fotos: (produto.fotos ?? []).length,
    recem_chegada: chegouHaPouco(produto.created_at, Date.now()),
  };
}

/**
 * As unidades à venda da agência, da última carregada para a mais antiga, com a
 * capa assinada. Falha de leitura LANÇA: uma página vazia afirmaria que a
 * agência não tem estoque.
 *
 * `escolher` recorta ANTES de assinar: a ficha de um auto mostra três parecidos e
 * não precisa assinar a foto do estoque inteiro.
 */
export async function unidadesPublicas(
  admin: SupabaseClient,
  catalogo: CatalogoPublico,
  escolher?: (unidades: UnidadePublica[]) => UnidadePublica[],
): Promise<UnidadePublica[]> {
  const org = catalogo.organizationId;
  const { data: fichas, error } = await admin
    .from("catalog_vehicle_details")
    .select(COLUNAS_DA_FICHA)
    .eq("organization_id", org)
    .eq("estado", "disponible")
    .limit(TETO_DE_UNIDADES);
  if (error) throw new Error(`ler_fichas_falhou: ${error.message}`);
  const porProduto = new Map(((fichas ?? []) as unknown as FichaGuardada[]).map((f) => [f.product_id, f]));
  if (porProduto.size === 0) return [];

  const ids = [...porProduto.keys()];
  const produtos: LinhaDoProduto[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error: erro } = await admin
      .from("catalog_products")
      .select(COLUNAS_DO_PRODUTO_PUBLICO)
      .eq("organization_id", org)
      .eq("ativo", true)
      .in("id", ids.slice(i, i + 200));
    if (erro) throw new Error(`ler_produtos_falhou: ${erro.message}`);
    produtos.push(...((data ?? []) as unknown as LinhaDoProduto[]));
  }
  produtos.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id.localeCompare(b.id)));

  let mostrados = produtos;
  if (escolher) {
    const porId = new Map(produtos.map((p) => [p.id, p]));
    const semFotos = produtos.map((p) => montarUnidade(p, porProduto.get(p.id)!, catalogo.config, new Map()));
    mostrados = escolher(semFotos).map((u) => porId.get(u.id)!);
  }
  const urls = await assinarFotos(admin, org, mostrados, true);
  return mostrados.map((p) => montarUnidade(p, porProduto.get(p.id)!, catalogo.config, urls));
}

/** As unidades para sugerir ao lado de `alvo`, ou no lugar de uma que já não está à venda. */
export function outrasUnidades(
  admin: SupabaseClient,
  catalogo: CatalogoPublico,
  alvo: UnidadePublica | null,
): Promise<UnidadePublica[]> {
  return unidadesPublicas(admin, catalogo, (us) => unidadesParecidas(us, alvo));
}

/** Uma unidade à venda, com todas as fotos. Vendida, oculta ou de outra agência: `null`. */
export async function unidadePublica(
  admin: SupabaseClient,
  catalogo: CatalogoPublico,
  productId: string,
): Promise<UnidadePublica | null> {
  const org = catalogo.organizationId;
  const { data: ficha, error } = await admin
    .from("catalog_vehicle_details")
    .select(COLUNAS_DA_FICHA)
    .eq("organization_id", org)
    .eq("product_id", productId)
    .eq("estado", "disponible")
    .maybeSingle();
  if (error) throw new Error(`ler_ficha_falhou: ${error.message}`);
  if (!ficha) return null;

  const { data: produto, error: erro } = await admin
    .from("catalog_products")
    .select(COLUNAS_DO_PRODUTO_PUBLICO)
    .eq("organization_id", org)
    .eq("id", productId)
    .eq("ativo", true)
    .maybeSingle();
  if (erro) throw new Error(`ler_produto_falhou: ${erro.message}`);
  if (!produto) return null;

  const linha = produto as unknown as LinhaDoProduto;
  const urls = await assinarFotos(admin, org, [linha], false);
  return montarUnidade(linha, ficha as unknown as FichaGuardada, catalogo.config, urls);
}
