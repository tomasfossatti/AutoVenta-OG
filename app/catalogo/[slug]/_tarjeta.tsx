import Link from "next/link";
import type { ReactNode } from "react";

import type { UnidadeDaTela } from "./_formato";

/** As peças que servem tanto ao servidor (ficha) quanto ao navegador (lista filtrada). */

export function BotaoDoWhatsapp({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`cw-whatsapp ${className}`}>
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-3-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1.1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.7 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.7-.8Z" />
      </svg>
      {children}
    </a>
  );
}

export function PrecoDaUnidade({ unidade: u }: { unidade: UnidadeDaTela }) {
  return (
    <div className="cw-precio">
      {u.precoRotulo ? <small>{u.precoRotulo}</small> : null}
      <b className={u.preco_cents === null ? "cw-consultar" : undefined}>{u.precoTexto}</b>
      {u.precoNota ? <em>{u.precoNota}</em> : null}
    </div>
  );
}

export function TarjetaDaUnidade({
  prefixo,
  unidade: u,
  textos,
  adiarFoto = true,
}: {
  /** Vazio no subdomínio da agência; `/catalogo/<slug>` no domínio do app. */
  prefixo: string;
  unidade: UnidadeDaTela;
  textos: { semFoto: string; consultar: string; fotos: string };
  adiarFoto?: boolean;
}) {
  const ficha = `${prefixo}/${u.id}`;
  return (
    <li className="cw-auto">
      {/* O título abaixo é o link que o leitor de tela anuncia; este é só para o toque. */}
      <Link href={ficha} className="cw-foto" tabIndex={-1} aria-hidden="true">
        {u.fotos[0] ? (
          // URL assinada e curta, de outro host: `next/image` exigiria allowlist no build.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={u.fotos[0]} alt="" loading={adiarFoto ? "lazy" : "eager"} decoding="async" />
        ) : (
          textos.semFoto
        )}
        {u.selo ? <span className="cw-sello">{u.selo}</span> : null}
        {u.total_de_fotos > 1 ? (
          <span className="cw-cuantas">
            {u.total_de_fotos} {textos.fotos}
          </span>
        ) : null}
      </Link>
      <div className="cw-datos">
        <h2>
          <Link href={ficha}>{u.nome}</Link>
        </h2>
        {u.resumo ? <p className="cw-suave">{u.resumo}</p> : null}
        {u.argumentos.length > 0 ? (
          <ul className="cw-argumentos">
            {u.argumentos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        ) : null}
        <PrecoDaUnidade unidade={u} />
        {u.whatsappUrl ? <BotaoDoWhatsapp href={u.whatsappUrl}>{textos.consultar}</BotaoDoWhatsapp> : null}
      </div>
    </li>
  );
}
