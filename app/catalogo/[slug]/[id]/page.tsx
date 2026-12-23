import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { linkDoWhatsapp } from "@/lib/autoventa/catalogo-web";
import { unidadePublica } from "@/lib/autoventa/catalogo-web-leitura";
import { ROTULOS_DO_CAMBIO, ROTULOS_DO_COMBUSTIVEL } from "@/lib/catalogo/vehiculo";
import { traduzir } from "@/lib/i18n/dicionario";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  catalogoDoCaminho,
  enderecoPublico,
  formatarKm,
  idiomaDoCatalogo,
  paraATela,
  prefixoDosLinks,
} from "../_formato";
import { MuitasVisitas } from "../_muitas-visitas";
import { GaleriaDaUnidade } from "./_galeria";

/**
 * A FICHA PÚBLICA DE UMA UNIDADE — fork AutoVenta (migration 9910).
 *
 * Mesma regra da lista: a agência sai do slug, a unidade precisa estar ativa e
 * `disponible`, e tudo o mais é 404. Uma unidade que foi señada depois de o
 * link circular responde 404 em vez de mostrar um auto que não está à venda.
 */
export const dynamic = "force-dynamic";

const FORMA_DO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Props {
  params: Promise<{ slug: string; id: string }>;
}

async function carregar(slug: string, id: string) {
  if (!FORMA_DO_ID.test(id)) return null;
  const catalogo = await catalogoDoCaminho(slug);
  if (catalogo === "limitado") return "limitado" as const;
  if (!catalogo) return null;
  const unidade = await unidadePublica(createAdminClient(), catalogo, id);
  if (!unidade) return null;
  return { catalogo, unidade: paraATela(unidade, idiomaDoCatalogo(catalogo.locale)) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, id } = await params;
  const achado = await carregar(slug, id);
  if (!achado || achado === "limitado") return { title: "404", robots: { index: false, follow: false } };
  const { catalogo, unidade } = achado;
  const titulo = `${unidade.nome} · ${catalogo.nome}`;
  const descricao = [unidade.resumo, unidade.precoTexto].filter(Boolean).join(" · ");
  return {
    // Absoluto: a página é da AGÊNCIA, e o comprador não precisa ler na aba o
    // nome do sistema que a agência usa (o modelo do layout raiz o acrescentaria).
    title: { absolute: titulo },
    description: descricao,
    // A capa assinada vale 1 h: é o que o WhatsApp e as redes leem quando o
    // link é compartilhado, logo depois de a página ser aberta.
    openGraph: { title: titulo, description: descricao, images: unidade.fotos.slice(0, 1) },
    alternates: { canonical: enderecoPublico(catalogo.slug, unidade.id) },
    robots: { index: true, follow: true },
  };
}

export default async function UnidadeDoCatalogoPage({ params }: Props) {
  const { slug, id } = await params;
  const achado = await carregar(slug, id);
  if (achado === "limitado") return <MuitasVisitas />;
  if (!achado) notFound();
  const { catalogo, unidade } = achado;
  const prefixo = await prefixoDosLinks(catalogo.slug, unidade.id);

  const t = (texto: string) => traduzir(texto, idiomaDoCatalogo(catalogo.locale));
  const whatsapp = catalogo.config.whatsapp;
  const endereco = enderecoPublico(catalogo.slug, unidade.id);
  const mensagem = `${t("Olá! Tenho interesse nesta unidade que vi no catálogo:")} ${unidade.nome}. ${endereco}`;

  const ficha: Array<[string, string | null]> = [
    [t("Condição do veículo"), unidade.condicionTexto],
    [t("Ano"), unidade.anio !== null ? String(unidade.anio) : null],
    [t("Quilometragem"), unidade.kilometros !== null ? formatarKm(unidade.kilometros) : null],
    [t("Combustível"), unidade.combustible ? t(ROTULOS_DO_COMBUSTIVEL[unidade.combustible]) : null],
    [t("Câmbio"), unidade.transmision ? t(ROTULOS_DO_CAMBIO[unidade.transmision]) : null],
    [t("Versão do veículo"), unidade.version],
    [t("Cor do veículo"), unidade.color],
  ];

  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href={prefixo || "/"} className="text-sm font-medium underline-offset-2 hover:underline">
            ← {t("Voltar ao catálogo")}
          </Link>
          <p className="truncate text-sm font-semibold">{catalogo.nome}</p>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[3fr_2fr]">
        <GaleriaDaUnidade
          fotos={unidade.fotos}
          nome={unidade.nome}
          textos={{ anterior: t("Foto anterior"), proxima: t("Próxima foto"), ver: t("Ver foto"), semFoto: t("Sem foto") }}
        />

        <section className="space-y-5">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">{unidade.nome}</h1>
            {unidade.resumo ? <p className="text-muted-foreground">{unidade.resumo}</p> : null}
            <p className={unidade.preco_cents !== null ? "text-3xl font-semibold" : "text-lg font-medium"}>
              {unidade.precoTexto}
            </p>
          </div>

          {whatsapp ? (
            <a
              href={linkDoWhatsapp(whatsapp, mensagem)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center rounded-md bg-primary px-4 py-3 text-base font-medium text-primary-foreground hover:bg-primary/90"
            >
              {t("Consultar por WhatsApp")}
            </a>
          ) : null}

          <dl className="divide-y rounded-lg border bg-background">
            {ficha
              .filter((linha): linha is [string, string] => linha[1] !== null && linha[1] !== "")
              .map(([rotulo, valor]) => (
                <div key={rotulo} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
                  <dt className="text-muted-foreground">{rotulo}</dt>
                  <dd className="text-right font-medium">{valor}</dd>
                </div>
              ))}
          </dl>

          {unidade.descricao ? (
            <p className="whitespace-pre-line text-sm leading-relaxed">{unidade.descricao}</p>
          ) : null}

          <p className="text-xs text-muted-foreground">
            {t("Os preços e a disponibilidade podem mudar. Confirme por WhatsApp antes de visitar.")}
          </p>
        </section>
      </main>
    </div>
  );
}
