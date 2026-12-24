/**
 * O CATÁLOGO WEB — fork AutoVenta, etapa 1 do stock por fotos (migration 9910).
 *
 * A página pública `/catalogo/<slug>` mostra as unidades que o agente oferece:
 * produto ativo com ficha de veículo em `disponible`. Não existe cópia do
 * estoque para a web; ela lê o mesmo catálogo que a tela e o agente, e por isso
 * a web, o agente e o painel nunca discordam sobre o que está à venda.
 *
 * Este arquivo é a parte pura (validação, número do WhatsApp, link, filtros da
 * página) e roda no servidor e no navegador. A leitura do banco mora em
 * `catalogo-web-leitura.ts`.
 */
import { z } from "zod";

import type { Combustible, Condicion, TipoDePrecio, Transmision } from "@/lib/catalogo/vehiculo";
import { formatCents } from "@/lib/money";

// ─── A chave de publicar ─────────────────────────────────────────────────────

export interface ConfiguracaoDoCatalogoWeb {
  habilitado: boolean;
  whatsapp: string | null;
  mostrar_precio: boolean;
}

/** O que vale quando a agência nunca abriu a tarjeta: nada é publicado. */
export const CONFIGURACAO_PADRAO: ConfiguracaoDoCatalogoWeb = {
  habilitado: false,
  whatsapp: null,
  mostrar_precio: true,
};

/**
 * O número como o dono escreve ("+54 9 351 123-4567", "(0351) 15…") vira só
 * dígitos, o formato do link wa.me e do CHECK da 9910. Vazio é `null` (sem
 * botão); fora de 8 a 15 dígitos é `undefined` (recusado com motivo).
 */
export function normalizarWhatsapp(entrada: string | null | undefined): string | null | undefined {
  if (entrada === null || entrada === undefined) return null;
  const digitos = entrada.replace(/\D/g, "");
  if (digitos === "") return null;
  if (digitos.length < 8 || digitos.length > 15) return undefined;
  return digitos;
}

export const configuracaoDoCatalogoWebSchema = z
  .object({
    habilitado: z.boolean(),
    mostrar_precio: z.boolean(),
    whatsapp: z.string().max(40).nullable().optional(),
  })
  .transform((v, ctx) => {
    const whatsapp = normalizarWhatsapp(v.whatsapp);
    if (whatsapp === undefined) {
      ctx.addIssue({ code: "custom", path: ["whatsapp"], message: "numero_invalido" });
      return z.NEVER;
    }
    return { habilitado: v.habilitado, mostrar_precio: v.mostrar_precio, whatsapp };
  });

/** O endereço público da agência, relativo à raiz do app. */
export function caminhoDoCatalogo(slug: string, productId?: string): string {
  const base = `/catalogo/${encodeURIComponent(slug)}`;
  return productId ? `${base}/${productId}` : base;
}

/**
 * O slug como chega no caminho. A organização nasce com `slugify` (letras,
 * números e hífen); qualquer outra forma não é de agência nenhuma e responde
 * 404 sem ir ao banco.
 */
export const FORMA_DO_SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function linkDoWhatsapp(numero: string, mensagem: string): string {
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;
}

// ─── A unidade como a página a mostra ────────────────────────────────────────

export interface UnidadePublica {
  id: string;
  nome: string;
  descricao: string | null;
  marca: string | null;
  /** `null` quando a agência escolheu não mostrar preço, ou o preço é zero. */
  preco_cents: number | null;
  moeda: string;
  /** Se `preco_cents` é o total ou só a entrega (migration 9914). */
  tipo_de_precio: TipoDePrecio;
  condicion: Condicion;
  modelo: string | null;
  version: string | null;
  anio: number | null;
  kilometros: number | null;
  combustible: Combustible | null;
  transmision: Transmision | null;
  color: string | null;
  /** URLs assinadas, na ordem da tela; a primeira é a capa. A lista só traz a capa. */
  fotos: string[];
  /** Quantas fotos a unidade tem, mesmo quando só a capa foi assinada. */
  total_de_fotos: number;
  /** Entrou no estoque há poucos dias (`DIAS_DE_NOVIDADE`). */
  recem_chegada: boolean;
}

/** Quantos dias uma unidade leva o selo de recém-chegada. */
export const DIAS_DE_NOVIDADE = 14;

export function chegouHaPouco(criadaEm: string, agora: number): boolean {
  const idade = agora - Date.parse(criadaEm);
  return idade >= 0 && idade < DIAS_DE_NOVIDADE * 86_400_000;
}

/**
 * O que a própria agência escreveu na descrição e pesa na decisão, para virar
 * etiqueta no cartão. Só reconhece frases literais desta lista: a etiqueta nunca
 * afirma algo que o texto não diga. Negado ("no es único dueño") não conta.
 */
const ARGUMENTOS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:unico dueno|unica duena|primera mano)\b/, "Único dono"],
  [/\bservices? oficial(?:es)?\b/, "Revisões na oficina oficial"],
  // Só quando não é o oficial, que já diz isto e mais.
  [/\bservices? al dia\b/, "Revisões em dia"],
  [/\b(?:lista|listo)s? para transferir\b/, "Pronto para transferir"],
  [/\b(?:4x4|doble traccion)\b/, "4x4"],
  [/\btecho (?:corredizo|panoramico|solar)\b/, "Teto solar"],
  [/\b(?:tapizado|asientos|interior|butacas) (?:de |en )?cuero\b/, "Bancos de couro"],
  [/\bcamara (?:de retroceso|trasera)\b/, "Câmera de ré"],
  [/\b(?:cubiertas|gomas) nuevas\b/, "Pneus novos"],
  [/\b(?:7|siete) (?:asientos|plazas)\b/, "7 lugares"],
];

export function argumentosDaDescricao(descricao: string | null, maximo = 3): string[] {
  if (!descricao) return [];
  const texto = semAcento(descricao);
  const achados: string[] = [];
  for (const [forma, rotulo] of ARGUMENTOS) {
    const m = forma.exec(texto);
    // A negação vale dentro da mesma frase, até três palavras antes.
    if (!m || /\b(?:no|sin|ni)(?:\s+[a-z]+){0,3}\s+$/.test(texto.slice(0, m.index))) continue;
    if (rotulo === "Revisões em dia" && achados.includes("Revisões na oficina oficial")) continue;
    achados.push(rotulo);
    if (achados.length === maximo) break;
  }
  return achados;
}

/**
 * As unidades que quem olha `alvo` também pode querer: pesa o preço próximo (só
 * na mesma moeda), a marca, a condição e o ano. Sem alvo (a unidade saiu da
 * venda), ficam as mais recentes, na ordem em que vieram.
 */
export function unidadesParecidas<T extends UnidadePublica>(
  unidades: readonly T[],
  alvo: UnidadePublica | null,
  maximo = 3,
): T[] {
  const outras = unidades.filter((u) => u.id !== alvo?.id);
  if (!alvo) return outras.slice(0, maximo);
  const distancia = (u: UnidadePublica) => {
    let d = 0;
    if (u.preco_cents !== null && alvo.preco_cents !== null && u.moeda === alvo.moeda && u.tipo_de_precio === alvo.tipo_de_precio) {
      d += Math.min(2, Math.abs(Math.log(u.preco_cents / alvo.preco_cents)) * 2);
    } else d += 1;
    if ((u.marca ?? "").trim() !== (alvo.marca ?? "").trim()) d += 0.4;
    if (u.condicion !== alvo.condicion) d += 0.6;
    d += u.anio !== null && alvo.anio !== null ? Math.min(1, Math.abs(u.anio - alvo.anio) / 8) : 0.5;
    return d;
  };
  return outras
    .map((u, i) => ({ u, i, d: distancia(u) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, maximo)
    .map((x) => x.u);
}

/** O preço só sai quando a agência quer mostrar e ele existe. */
export function precoPublico(precoCents: number, mostrarPrecio: boolean): number | null {
  return mostrarPrecio && precoCents > 0 ? precoCents : null;
}

/**
 * O preço de um auto não tem centavos que importem: "$ 45.000.000" lê melhor
 * que "$ 45.000.000,00". Só some a parte decimal ZERADA; um preço com centavos
 * de verdade continua inteiro.
 */
export function precoSemCentavosZerados(cents: number, moeda: string): string {
  const texto = formatCents(cents, moeda);
  return cents % 100 === 0 ? texto.replace(/[.,]00(?=\D*$)/, "") : texto;
}

// ─── Os filtros da página ────────────────────────────────────────────────────

export const ORDENS = ["recientes", "precio_asc", "precio_desc", "anio_desc", "km_asc"] as const;
export type Ordem = (typeof ORDENS)[number];

export interface FiltrosDoCatalogo {
  texto: string;
  condicion: Condicion | "todas";
  marca: string | "todas";
  ordem: Ordem;
}

export const FILTROS_INICIAIS: FiltrosDoCatalogo = {
  texto: "",
  condicion: "todas",
  marca: "todas",
  ordem: "recientes",
};

function semAcento(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** As marcas presentes no estoque, para o seletor, em ordem alfabética. */
export function marcasDoEstoque(unidades: readonly UnidadePublica[]): string[] {
  const marcas = new Set<string>();
  for (const u of unidades) if (u.marca && u.marca.trim()) marcas.add(u.marca.trim());
  return [...marcas].sort((a, b) => a.localeCompare(b, "es"));
}

/**
 * Filtra e ordena no navegador. Uma agência chica tem dezenas de unidades, não
 * milhares: trazer tudo uma vez e filtrar na hora evita uma ida ao servidor por
 * tecla. A ordem "recientes" é a que o servidor entregou.
 *
 * Unidade sem preço (ou com preço oculto) vai para o fim nas ordens por preço,
 * nos dois sentidos: "consultar" não é nem o mais barato nem o mais caro. E o
 * preço só se compara dentro da mesma moeda: sem cotação no sistema, US$ 15.000
 * e $ 15.000.000 não têm ordem entre si, então as unidades em pesos vêm antes
 * e as em dólares depois, cada grupo ordenado pelo preço.
 */
export function filtrarUnidades(
  unidades: readonly UnidadePublica[],
  filtros: FiltrosDoCatalogo,
): UnidadePublica[] {
  const termos = semAcento(filtros.texto).split(/\s+/).filter(Boolean);
  const filtradas = unidades.filter((u) => {
    if (filtros.condicion !== "todas" && u.condicion !== filtros.condicion) return false;
    if (filtros.marca !== "todas" && (u.marca ?? "").trim() !== filtros.marca) return false;
    if (termos.length === 0) return true;
    const alvo = semAcento(
      [u.nome, u.marca, u.modelo, u.version, u.anio, u.color].filter((x) => x !== null && x !== "").join(" "),
    );
    return termos.every((t) => alvo.includes(t));
  });

  const porNumero = (valor: (u: UnidadePublica) => number | null, sentido: 1 | -1, porMoeda = false) =>
    filtradas
      .map((u, i) => ({ u, i }))
      .sort((a, b) => {
        const va = valor(a.u);
        const vb = valor(b.u);
        if (va === null && vb === null) return a.i - b.i;
        if (va === null) return 1;
        if (vb === null) return -1;
        if (porMoeda && a.u.moeda !== b.u.moeda) return a.u.moeda.localeCompare(b.u.moeda);
        return va === vb ? a.i - b.i : (va - vb) * sentido;
      })
      .map((x) => x.u);

  switch (filtros.ordem) {
    case "precio_asc":
      return porNumero((u) => u.preco_cents, 1, true);
    case "precio_desc":
      return porNumero((u) => u.preco_cents, -1, true);
    case "anio_desc":
      return porNumero((u) => u.anio, -1);
    case "km_asc":
      return porNumero((u) => u.kilometros, 1);
    default:
      return filtradas;
  }
}
