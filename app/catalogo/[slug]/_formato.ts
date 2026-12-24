/**
 * O texto de cada unidade, montado no SERVIDOR: preço na convenção da moeda,
 * quilometragem e rótulos no idioma da agência. O navegador só filtra e ordena
 * (`filtrarUnidades`), sem precisar do dicionário inteiro.
 */
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { ipDoCliente } from "@/lib/http/ip-do-cliente";

import {
  argumentosDaDescricao,
  caminhoDoCatalogo,
  linkDoWhatsapp,
  precoSemCentavosZerados,
  type UnidadePublica,
} from "@/lib/autoventa/catalogo-web";
import { catalogoPublicoDoSlug, type CatalogoPublico } from "@/lib/autoventa/catalogo-web-leitura";
import { enderecoDoCatalogo, slugDoHost, type OndeAtende } from "@/lib/autoventa/dominio-do-catalogo";
import {
  ROTULOS_DA_CONDICAO,
  ROTULOS_DO_CAMBIO,
  ROTULOS_DO_COMBUSTIVEL,
} from "@/lib/catalogo/vehiculo";
import { env } from "@/lib/env";
import { traduzir } from "@/lib/i18n/dicionario";
import { normalizarIdioma, type Idioma } from "@/lib/i18n/idiomas";
import { createAdminClient } from "@/lib/supabase/admin";

export interface UnidadeDaTela extends UnidadePublica {
  precoTexto: string;
  /** "Entrega" e o que falta, quando o monto não é o preço total. */
  precoRotulo: string | null;
  precoNota: string | null;
  /** O selo da foto: "0 km" ou "Novo ingresso". */
  selo: string | null;
  /** O que a descrição destaca, já traduzido. */
  argumentos: string[];
  /** A conversa que já nomeia este auto, ou `null` sem número carregado. */
  whatsappUrl: string | null;
  /** "2021 · 85.000 km · Nafta · Automática", só com o que está preenchido. */
  resumo: string;
  condicionTexto: string;
}

/** Visitas por IP e por agência, por minuto. Folgado para quem navega; curto para quem raspa. */
export const TETO_POR_IP = 120;
const JANELA_SEGUNDOS = 60;

/**
 * Uma leitura por requisição: a página e o `generateMetadata` dividem o
 * resultado, e o teto conta uma vez. Acima do teto, `"limitado"` ANTES de ir ao
 * banco: a página é aberta e cada visita custa consultas e assinaturas de foto.
 */
export const catalogoDoCaminho = cache(async (slug: string): Promise<CatalogoPublico | "limitado" | null> => {
  const ip = ipDoCliente(await headers());
  if (ip !== null) {
    const limite = await checkRateLimit(`catalogo-web:${slug}:${ip}`, TETO_POR_IP, JANELA_SEGUNDOS);
    if (!limite.allowed) return "limitado";
  }
  return catalogoPublicoDoSlug(createAdminClient(), slug);
});

function ondeAtende(): OndeAtende {
  return { dominio: env.AUTOVENTA_CATALOGO_DOMINIO, appUrl: env.NEXT_PUBLIC_APP_URL };
}

/** O endereço público de um catálogo já resolvido, ou de uma unidade dele. */
export function enderecoPublico(slug: string, productId?: string): string {
  return enderecoDoCatalogo(slug, ondeAtende(), productId);
}

/**
 * O prefixo dos links internos: vazio no subdomínio da agência, `/catalogo/<slug>`
 * no domínio do app. Com o subdomínio ligado, quem entra pelo endereço antigo vai
 * para o novo. Chamar só DEPOIS de achar o catálogo: o subdomínio de uma agência
 * que não publicou não tem certificado, e o visitante veria um erro do navegador
 * em vez do 404.
 */
export async function prefixoDosLinks(slug: string, productId?: string): Promise<string> {
  if (slugDoHost((await headers()).get("host"), ondeAtende()) === slug) return "";
  const endereco = enderecoPublico(slug, productId);
  if (new URL(endereco).host !== new URL(env.NEXT_PUBLIC_APP_URL).host) redirect(endereco);
  return caminhoDoCatalogo(slug);
}

export function idiomaDoCatalogo(locale: string): Idioma {
  return normalizarIdioma(locale);
}

export function formatarKm(km: number): string {
  return `${km.toLocaleString("es-AR")} km`;
}

export function paraATela(u: UnidadePublica, catalogo: CatalogoPublico): UnidadeDaTela {
  const idioma = idiomaDoCatalogo(catalogo.locale);
  const t = (texto: string) => traduzir(texto, idioma);
  const partes = [
    u.anio !== null ? String(u.anio) : null,
    u.kilometros !== null ? formatarKm(u.kilometros) : null,
    u.combustible ? t(ROTULOS_DO_COMBUSTIVEL[u.combustible]) : null,
    u.transmision ? t(ROTULOS_DO_CAMBIO[u.transmision]) : null,
  ].filter((p): p is string => p !== null);
  const soAEntrega = u.preco_cents !== null && u.tipo_de_precio === "entrega";
  const endereco = enderecoPublico(catalogo.slug, u.id);
  return {
    ...u,
    precoRotulo: soAEntrega ? t("Entrega") : null,
    precoNota: soAEntrega ? t("Com saldo a financiar") : null,
    selo: u.condicion === "0km" ? t(ROTULOS_DA_CONDICAO["0km"]) : u.recem_chegada ? t("Recém-chegado") : null,
    argumentos: argumentosDaDescricao(u.descricao).map(t),
    whatsappUrl: catalogo.config.whatsapp
      ? linkDoWhatsapp(
          catalogo.config.whatsapp,
          `${t("Olá! Tenho interesse nesta unidade que vi no catálogo:")} ${u.nome}. ${endereco}`,
        )
      : null,
    precoTexto: u.preco_cents !== null ? precoSemCentavosZerados(u.preco_cents, u.moeda) : t("Consultar preço"),
    resumo: partes.join(" · "),
    condicionTexto: t(ROTULOS_DA_CONDICAO[u.condicion]),
  };
}

/** O que a aba, o ícone e a barra do celular mostram: a agência, não o sistema dela. */
export function identidadeNaAba(catalogo: CatalogoPublico): Metadata {
  const logo = catalogo.agencia.logoUrl;
  return {
    applicationName: catalogo.nome,
    appleWebApp: { title: catalogo.nome },
    ...(logo ? { icons: { icon: logo, apple: logo } } : {}),
  };
}

export async function corDaBarra(slug: string): Promise<Viewport> {
  const catalogo = await catalogoDoCaminho(slug);
  return catalogo && catalogo !== "limitado" ? { themeColor: catalogo.agencia.colores.fondo } : {};
}
