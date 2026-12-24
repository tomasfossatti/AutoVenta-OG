import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { outrasUnidades, unidadePublica } from "@/lib/autoventa/catalogo-web-leitura";
import { ROTULOS_DO_CAMBIO, ROTULOS_DO_COMBUSTIVEL } from "@/lib/catalogo/vehiculo";
import { traduzir } from "@/lib/i18n/dicionario";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  catalogoDoCaminho,
  corDaBarra,
  enderecoPublico,
  formatarKm,
  idiomaDoCatalogo,
  identidadeNaAba,
  paraATela,
  prefixoDosLinks,
} from "../_formato";
import { MuitasVisitas } from "../_muitas-visitas";
import { MarcoDoCatalogo, OQueAAgenciaOferece, textosDoCartao, type UnidadeDaTela } from "../_piezas";
import { BotaoDoWhatsapp, PrecoDaUnidade, TarjetaDaUnidade } from "../_tarjeta";
import { GaleriaDaUnidade } from "./_galeria";

/**
 * A FICHA PÚBLICA DE UMA UNIDADE — fork AutoVenta (migration 9910).
 *
 * Mesma regra da lista: a agência sai do slug e a unidade precisa estar ativa e
 * `disponible`. Uma unidade que já não está à venda (ou que nunca existiu: a
 * resposta é a mesma, para não confirmar nada) mostra um aviso com outras da
 * agência, fora dos buscadores. O link que circulou num grupo segue trazendo
 * alguém que quer comprar um auto. Agência sem catálogo publicado é 404.
 */
export const dynamic = "force-dynamic";

const FORMA_DO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Props {
  params: Promise<{ slug: string; id: string }>;
}

const carregar = cache(async (slug: string, id: string) => {
  if (!FORMA_DO_ID.test(id)) return null;
  const catalogo = await catalogoDoCaminho(slug);
  if (!catalogo || catalogo === "limitado") return catalogo;
  const publica = await unidadePublica(createAdminClient(), catalogo, id);
  return { catalogo, publica, unidade: publica ? paraATela(publica, catalogo) : null };
});

export async function generateViewport({ params }: Props): Promise<Viewport> {
  return corDaBarra((await params).slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, id } = await params;
  const achado = await carregar(slug, id);
  if (!achado || achado === "limitado") return { title: "404", robots: { index: false, follow: false } };
  const { catalogo, unidade } = achado;
  if (!unidade) {
    return { ...identidadeNaAba(catalogo), title: { absolute: catalogo.nome }, robots: { index: false, follow: false } };
  }
  const titulo = `${unidade.nome} · ${catalogo.nome}`;
  const preco = unidade.precoRotulo ? `${unidade.precoRotulo} ${unidade.precoTexto}` : unidade.precoTexto;
  const descricao = [unidade.resumo, preco].filter(Boolean).join(" · ");
  return {
    ...identidadeNaAba(catalogo),
    // Absoluto: a página é da AGÊNCIA, e o comprador não precisa ler na aba o
    // nome do sistema que a agência usa (o modelo do layout raiz o acrescentaria).
    title: { absolute: titulo },
    description: descricao,
    // A capa assinada vale 1 h: é o que o WhatsApp e as redes leem quando o
    // link é compartilhado, logo depois de a página ser aberta.
    openGraph: { title: titulo, description: descricao, siteName: catalogo.nome, images: unidade.fotos.slice(0, 1) },
    alternates: { canonical: enderecoPublico(catalogo.slug, unidade.id) },
    robots: { index: true, follow: true },
  };
}

export default async function UnidadeDoCatalogoPage({ params }: Props) {
  const { slug, id } = await params;
  const achado = await carregar(slug, id);
  if (achado === "limitado") return <MuitasVisitas />;
  if (!achado) notFound();
  const { catalogo, publica, unidade } = achado;
  const prefixo = await prefixoDosLinks(catalogo.slug, id);

  const t = (texto: string) => traduzir(texto, idiomaDoCatalogo(catalogo.locale));
  const outras = (await outrasUnidades(createAdminClient(), catalogo, publica)).map((u) => paraATela(u, catalogo));

  if (!unidade) {
    return (
      <MarcoDoCatalogo catalogo={catalogo} prefixo={prefixo}>
        <main className="cw-ancho">
          <section className="cw-aviso">
            <h1>{t("Esta unidade já não está disponível")}</h1>
            <p>{t("Pode ter sido vendida ou reservada. Veja o que temos agora.")}</p>
            <Link href={prefixo || "/"} className="cw-boton">
              {t("Ver todo o catálogo")}
            </Link>
          </section>
          <OutrasUnidades titulo={t("Disponíveis agora")} prefixo={prefixo} unidades={outras} t={t} />
        </main>
      </MarcoDoCatalogo>
    );
  }

  const ficha: Array<[string, string | null]> = [
    [t("Condição do veículo"), unidade.condicionTexto],
    [t("Ano"), unidade.anio !== null ? String(unidade.anio) : null],
    [t("Quilometragem"), unidade.kilometros !== null ? formatarKm(unidade.kilometros) : null],
    [t("Combustível"), unidade.combustible ? t(ROTULOS_DO_COMBUSTIVEL[unidade.combustible]) : null],
    [t("Câmbio"), unidade.transmision ? t(ROTULOS_DO_CAMBIO[unidade.transmision]) : null],
    [t("Versão do veículo"), unidade.version],
    [t("Cor do veículo"), unidade.color],
  ];
  const consultar = unidade.whatsappUrl;

  return (
    <MarcoDoCatalogo
      catalogo={catalogo}
      prefixo={prefixo}
      voltar
      fixa={
        consultar ? (
          <>
            <PrecoDaUnidade unidade={unidade} />
            <BotaoDoWhatsapp href={consultar}>{t("Consultar")}</BotaoDoWhatsapp>
          </>
        ) : null
      }
    >
      <main className="cw-ancho">
        <div className="cw-ficha">
          <GaleriaDaUnidade
            fotos={unidade.fotos}
            nome={unidade.nome}
            selo={unidade.selo}
            textos={{ anterior: t("Foto anterior"), proxima: t("Próxima foto"), semFoto: t("Sem foto") }}
          />
          <section className="cw-lado">
            <h1>{unidade.nome}</h1>
            {unidade.argumentos.length > 0 ? (
              <ul className="cw-argumentos">
                {unidade.argumentos.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            ) : null}
            <PrecoDaUnidade unidade={unidade} />
            {consultar ? (
              <BotaoDoWhatsapp href={consultar} className="cw-solo-ancho">
                {t("Consultar por WhatsApp")}
              </BotaoDoWhatsapp>
            ) : null}
            <dl className="cw-tabla">
              {ficha
                .filter((linha): linha is [string, string] => linha[1] !== null && linha[1] !== "")
                .map(([rotulo, valor]) => (
                  <div key={rotulo}>
                    <dt>{rotulo}</dt>
                    <dd>{valor}</dd>
                  </div>
                ))}
            </dl>
            {unidade.descricao ? <p className="cw-descripcion">{unidade.descricao}</p> : null}
          </section>
        </div>
        <OQueAAgenciaOferece catalogo={catalogo} />
        <OutrasUnidades titulo={t("Também pode interessar")} prefixo={prefixo} unidades={outras} t={t} />
      </main>
    </MarcoDoCatalogo>
  );
}

function OutrasUnidades({
  titulo,
  prefixo,
  unidades,
  t,
}: {
  titulo: string;
  prefixo: string;
  unidades: UnidadeDaTela[];
  t: (texto: string) => string;
}) {
  if (unidades.length === 0) return null;
  return (
    <section className="cw-otros">
      <h2>{titulo}</h2>
      <ul className="cw-grilla">
        {unidades.map((u) => (
          <TarjetaDaUnidade key={u.id} prefixo={prefixo} unidade={u} textos={textosDoCartao(t)} />
        ))}
      </ul>
    </section>
  );
}
