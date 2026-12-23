import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { linkDoWhatsapp } from "@/lib/autoventa/catalogo-web";
import type { CatalogoPublico } from "@/lib/autoventa/catalogo-web-leitura";
import { variablesDelCatalogo } from "@/lib/autoventa/colores-del-logo";
import { traduzir } from "@/lib/i18n/dicionario";

import { idiomaDoCatalogo, type UnidadeDaTela } from "./_formato";
import { BotaoDoWhatsapp } from "./_tarjeta";
import "../catalogo-web.css";

/**
 * O que a lista, a ficha e o aviso de "já não está à venda" têm em comum: o
 * cabeçalho com o logo, o que a agência oferece e o rodapé com os dados dela.
 * Tudo sai do que a agência carregou; o que falta não ocupa lugar.
 */
export function MarcoDoCatalogo({
  catalogo,
  prefixo,
  voltar = false,
  fixa,
  children,
}: {
  catalogo: CatalogoPublico;
  /** Vazio no subdomínio da agência; `/catalogo/<slug>` no domínio do app. */
  prefixo: string;
  voltar?: boolean;
  /** A barra de contato fixa embaixo no celular. Sem número de WhatsApp, não há. */
  fixa?: ReactNode;
  children: ReactNode;
}) {
  const t = (texto: string) => traduzir(texto, idiomaDoCatalogo(catalogo.locale));
  const { agencia } = catalogo;
  const consulta = consultaGeral(catalogo);
  return (
    <div className="cw" style={variablesDelCatalogo(agencia.colores) as CSSProperties}>
      <header className="cw-cabecera">
        <div className="cw-ancho">
          {voltar ? (
            <Link href={prefixo || "/"} className="cw-volver">
              ‹ {t("Todos os veículos")}
            </Link>
          ) : null}
          <Link href={prefixo || "/"} aria-label={catalogo.nome}>
            {agencia.logoUrl ? (
              // Logo do bucket público de quem hospeda, fora da allowlist de `next/image`.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={agencia.logoUrl} alt={catalogo.nome} className="cw-logo" />
            ) : (
              <span className="cw-nombre">{catalogo.nome}</span>
            )}
          </Link>
          {consulta ? (
            <BotaoDoWhatsapp href={consulta} className="cw-solo-ancho">
              {t("Fale conosco")}
            </BotaoDoWhatsapp>
          ) : null}
        </div>
      </header>
      {children}
      <footer className="cw-pie">
        <div className="cw-ancho">
          {agencia.direccion || agencia.horarios ? (
            <div>
              <h2>{t("Venha ver de perto")}</h2>
              {agencia.direccion ? (
                <>
                  <p>{agencia.direccion}</p>
                  <a
                    href={`https://maps.google.com/?q=${encodeURIComponent(agencia.direccion)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("Como chegar")}
                  </a>
                </>
              ) : null}
              {agencia.horarios ? <p>{agencia.horarios}</p> : null}
            </div>
          ) : null}
          {agencia.instagram ? (
            <div>
              <h2>{t("Siga a gente")}</h2>
              <a href={`https://instagram.com/${agencia.instagram}/`} target="_blank" rel="noopener noreferrer">
                Instagram: @{agencia.instagram}
              </a>
            </div>
          ) : null}
          <p className="cw-legal">
            {t("Os preços e a disponibilidade podem mudar. Confirme por WhatsApp antes de visitar.")}
          </p>
        </div>
      </footer>
      {fixa ? <div className="cw-fija">{fixa}</div> : null}
    </div>
  );
}

/** O link de consulta que não fala de um auto em particular, ou `null` sem número. */
export function consultaGeral(catalogo: CatalogoPublico): string | null {
  const t = (texto: string) => traduzir(texto, idiomaDoCatalogo(catalogo.locale));
  return catalogo.config.whatsapp
    ? linkDoWhatsapp(catalogo.config.whatsapp, t("Olá! Vi o catálogo e quero fazer uma consulta."))
    : null;
}

export function OQueAAgenciaOferece({ catalogo }: { catalogo: CatalogoPublico }) {
  const t = (texto: string) => traduzir(texto, idiomaDoCatalogo(catalogo.locale));
  const { financia, tomaUsados, garantiaEscrita } = catalogo.agencia;
  const ofertas = [
    financia ? [t("Financiamos"), t("Você dá uma parte e paga o resto em cotas. Consulte as condições.")] : null,
    tomaUsados ? [t("Recebemos o seu usado"), t("Avaliamos o seu veículo e ele entra como parte do pagamento.")] : null,
    garantiaEscrita ? [t("Garantia por escrito"), t("Entregamos assinada junto com os documentos.")] : null,
  ].filter((o): o is string[] => o !== null);
  const whatsapp = catalogo.config.whatsapp;
  return (
    <>
      {ofertas.length > 0 ? (
        <ul className="cw-ofertas">
          {ofertas.map(([titulo, texto]) => (
            <li key={titulo}>
              <b>{titulo}</b>
              <span>{texto}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {tomaUsados && whatsapp ? (
        <section className="cw-usado">
          <h2>{t("Tem um veículo para dar de entrada?")}</h2>
          <p>{t("Mande fotos, ano e quilometragem por WhatsApp e enviamos uma avaliação.")}</p>
          <a
            className="cw-boton"
            href={linkDoWhatsapp(whatsapp, t("Olá! Quero avaliar meu usado para dar como parte do pagamento."))}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("Avaliar meu usado")}
          </a>
        </section>
      ) : null}
    </>
  );
}

/** Os textos que o cartão usa, resolvidos no servidor. */
export function textosDoCartao(t: (texto: string) => string) {
  return { semFoto: t("Sem foto"), consultar: t("Consultar por esta unidade"), fotos: t("fotos") };
}

export type { UnidadeDaTela };
