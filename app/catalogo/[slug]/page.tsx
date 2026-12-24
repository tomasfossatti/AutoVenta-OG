import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { marcasDoEstoque } from "@/lib/autoventa/catalogo-web";
import { unidadesPublicas } from "@/lib/autoventa/catalogo-web-leitura";
import { traduzir } from "@/lib/i18n/dicionario";
import { createAdminClient } from "@/lib/supabase/admin";

import { catalogoDoCaminho, corDaBarra, enderecoPublico, idiomaDoCatalogo, identidadeNaAba, paraATela, prefixoDosLinks } from "./_formato";
import { ListadoDoCatalogo } from "./_listado";
import { MuitasVisitas } from "./_muitas-visitas";
import { consultaGeral, MarcoDoCatalogo, OQueAAgenciaOferece, textosDoCartao } from "./_piezas";
import { BotaoDoWhatsapp } from "./_tarjeta";

/**
 * O CATÁLOGO WEB DA AGÊNCIA — fork AutoVenta (migration 9910).
 *
 * Página aberta, sem login: quem chega é o comprador que viu o link num post,
 * num estado de WhatsApp ou na bio do Instagram. Mostra as unidades que o
 * agente oferece (ativas, com ficha `disponible`), lidas na hora do catálogo da
 * tela; não há cópia para sincronizar.
 *
 * A organização sai SÓ do slug do caminho, e só se a agência ligou a chave na
 * tela do catálogo. Agência inexistente, suspensa ou que não publicou recebem o
 * mesmo 404.
 *
 * `force-dynamic`: o estoque muda durante o dia (uma seña tira a unidade da
 * venda na hora) e as fotos saem com URL assinada de 1 h.
 */
export const dynamic = "force-dynamic";

/** A página e o `generateMetadata` (a foto que o WhatsApp mostra) dividem a leitura. */
const estoqueDoCaminho = cache(async (slug: string) => {
  const catalogo = await catalogoDoCaminho(slug);
  return catalogo && catalogo !== "limitado" ? unidadesPublicas(createAdminClient(), catalogo) : [];
});

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  return corDaBarra((await params).slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const catalogo = await catalogoDoCaminho(slug);
  if (!catalogo || catalogo === "limitado") return { title: "404", robots: { index: false, follow: false } };
  const t = (texto: string) => traduzir(texto, idiomaDoCatalogo(catalogo.locale));
  const titulo = `${catalogo.nome} · ${t("Catálogo de veículos")}`;
  const descricao = `${catalogo.nome}: ${t("unidades disponíveis")}.`;
  const capa = (await estoqueDoCaminho(slug)).find((u) => u.fotos[0])?.fotos[0] ?? catalogo.agencia.logoUrl;
  return {
    ...identidadeNaAba(catalogo),
    // Absoluto: a página é da AGÊNCIA, e o comprador não precisa ler na aba o
    // nome do sistema que a agência usa (o modelo do layout raiz o acrescentaria).
    title: { absolute: titulo },
    description: descricao,
    openGraph: { title: titulo, description: descricao, siteName: catalogo.nome, type: "website", ...(capa ? { images: [capa] } : {}) },
    alternates: { canonical: enderecoPublico(catalogo.slug) },
    robots: { index: true, follow: true },
  };
}

export default async function CatalogoWebPage({ params }: Props) {
  const { slug } = await params;
  const catalogo = await catalogoDoCaminho(slug);
  if (catalogo === "limitado") return <MuitasVisitas />;
  if (!catalogo) notFound();
  const prefixo = await prefixoDosLinks(catalogo.slug);

  const t = (texto: string) => traduzir(texto, idiomaDoCatalogo(catalogo.locale));
  const unidades = (await estoqueDoCaminho(slug)).map((u) => paraATela(u, catalogo));
  const { financia, tomaUsados } = catalogo.agencia;
  const promessa =
    financia && tomaUsados
      ? t("Financiamos e recebemos o seu usado como parte do pagamento.")
      : financia
        ? t("Financiamos a sua próxima unidade.")
        : tomaUsados
          ? t("Recebemos o seu usado como parte do pagamento.")
          : t("Escolha a sua e fale direto com a gente.");
  const titulo = t("Seu próximo veículo está aqui");
  const consulta = consultaGeral(catalogo);

  return (
    <MarcoDoCatalogo
      catalogo={catalogo}
      prefixo={prefixo}
      fixa={consulta ? <BotaoDoWhatsapp href={consulta}>{t("Consultar por WhatsApp")}</BotaoDoWhatsapp> : null}
    >
      <main>
        {unidades.length === 0 ? (
          <div className="cw-ancho">
            <section className="cw-aviso">
              <h1>{titulo}</h1>
              <p>
                {t(
                  "No momento não há unidades disponíveis. Escreva para nós e avisamos quando chegar o que você procura.",
                )}
              </p>
            </section>
          </div>
        ) : (
          <ListadoDoCatalogo
            prefixo={prefixo}
            unidades={unidades}
            marcas={marcasDoEstoque(unidades)}
            cartao={textosDoCartao(t)}
            textos={{
              titulo,
              promessa,
              filtros: t("Filtros do catálogo"),
              buscar: t("Buscar por marca, modelo ou ano"),
              ejemploDeBusca: t("Marca, modelo ou ano"),
              zeroKm: t("0 km"),
              usado: t("Usado"),
              todas: t("Todos"),
              ordenar: t("Ordenar por"),
              recentes: t("Mais recentes"),
              menorPreco: t("Menor preço"),
              maiorPreco: t("Maior preço"),
              anoNovo: t("Ano mais novo"),
              menosKm: t("Menos quilômetros"),
              nenhuma: t("Nenhuma unidade com esses filtros."),
              limpar: t("Limpar filtros"),
              contagem: { um: t("unidade disponível"), varios: t("unidades disponíveis") },
            }}
          />
        )}
        <div className="cw-ancho">
          <OQueAAgenciaOferece catalogo={catalogo} />
        </div>
      </main>
    </MarcoDoCatalogo>
  );
}
