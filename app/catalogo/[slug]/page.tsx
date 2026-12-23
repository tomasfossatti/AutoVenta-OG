import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { linkDoWhatsapp, marcasDoEstoque } from "@/lib/autoventa/catalogo-web";
import { unidadesPublicas } from "@/lib/autoventa/catalogo-web-leitura";
import { traduzir } from "@/lib/i18n/dicionario";
import { createAdminClient } from "@/lib/supabase/admin";

import { catalogoDoCaminho, enderecoPublico, idiomaDoCatalogo, paraATela, prefixoDosLinks } from "./_formato";
import { ListadoDoCatalogo } from "./_listado";
import { MuitasVisitas } from "./_muitas-visitas";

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

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const catalogo = await catalogoDoCaminho(slug);
  if (!catalogo || catalogo === "limitado") return { title: "404", robots: { index: false, follow: false } };
  const t = (texto: string) => traduzir(texto, idiomaDoCatalogo(catalogo.locale));
  const titulo = `${catalogo.nome} · ${t("Catálogo de veículos")}`;
  return {
    // Absoluto: a página é da AGÊNCIA, e o comprador não precisa ler na aba o
    // nome do sistema que a agência usa (o modelo do layout raiz o acrescentaria).
    title: { absolute: titulo },
    description: `${catalogo.nome}: ${t("unidades disponíveis")}.`,
    openGraph: { title: titulo, type: "website" },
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

  const idioma = idiomaDoCatalogo(catalogo.locale);
  const t = (texto: string) => traduzir(texto, idioma);
  const unidades = (await unidadesPublicas(createAdminClient(), catalogo)).map((u) => paraATela(u, idioma));
  const whatsapp = catalogo.config.whatsapp;
  const contar = (n: number) => `${n} ${t(n === 1 ? "unidade disponível" : "unidades disponíveis")}`;

  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight">{catalogo.nome}</h1>
            <p className="text-sm text-muted-foreground">{t("Catálogo de veículos")}</p>
          </div>
          {whatsapp ? (
            <a
              href={linkDoWhatsapp(whatsapp, t("Olá! Vi o catálogo e quero fazer uma consulta."))}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              {t("Consultar por WhatsApp")}
            </a>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        {unidades.length === 0 ? (
          <p className="rounded-lg border bg-background p-6 text-center text-muted-foreground">
            {t(
              "No momento não há unidades disponíveis. Escreva para nós e avisamos quando chegar o que você procura.",
            )}
          </p>
        ) : (
          <ListadoDoCatalogo
            prefixo={prefixo}
            unidades={unidades}
            marcas={marcasDoEstoque(unidades)}
            textos={{
              filtros: t("Filtros do catálogo"),
              buscar: t("Buscar por marca, modelo ou ano"),
              todasCondicoes: t("Todas as condições"),
              zeroKm: t("0 km"),
              usado: t("Usado"),
              todasMarcas: t("Todas as marcas"),
              ordenar: t("Ordenar por"),
              recentes: t("Mais recentes"),
              menorPreco: t("Menor preço"),
              maiorPreco: t("Maior preço"),
              anoNovo: t("Ano mais novo"),
              menosKm: t("Menos quilômetros"),
              nenhuma: t("Nenhuma unidade com esses filtros."),
              limpar: t("Limpar filtros"),
              semFoto: t("Sem foto"),
              contagem: {
                um: t("unidade disponível"),
                varios: t("unidades disponíveis"),
              },
            }}
          />
        )}
      </main>

      <footer className="border-t bg-background">
        <p className="mx-auto w-full max-w-6xl px-4 py-4 text-xs text-muted-foreground sm:px-6">
          {unidades.length > 0 ? `${contar(unidades.length)}. ` : ""}
          {t("Os preços e a disponibilidade podem mudar. Confirme por WhatsApp antes de visitar.")}
        </p>
      </footer>
    </div>
  );
}
