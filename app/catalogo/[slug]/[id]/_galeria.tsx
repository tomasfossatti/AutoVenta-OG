"use client";

import { useRef, useState } from "react";

/**
 * As fotos da ficha num carril que se desliza com o dedo, com setas para quem usa
 * mouse ou teclado e o contador à vista. Sem biblioteca: quem encaixa cada foto
 * é o `scroll-snap` do navegador.
 */
export function GaleriaDaUnidade({
  fotos,
  nome,
  selo,
  textos,
}: {
  fotos: string[];
  nome: string;
  selo: string | null;
  textos: { anterior: string; proxima: string; semFoto: string };
}) {
  const carril = useRef<HTMLDivElement>(null);
  const [atual, setAtual] = useState(0);

  if (fotos.length === 0) return <div className="cw-fotos cw-foto">{textos.semFoto}</div>;

  const ir = (indice: number) => {
    const el = carril.current;
    if (el) el.scrollTo({ left: ((indice + fotos.length) % fotos.length) * el.clientWidth });
  };

  return (
    <div className="cw-fotos">
      {selo ? <span className="cw-sello">{selo}</span> : null}
      <div
        ref={carril}
        className="cw-carril"
        tabIndex={fotos.length > 1 ? 0 : undefined}
        role="group"
        aria-label={nome}
        onScroll={(e) => setAtual(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
      >
        {fotos.map((f, i) => (
          <div key={f}>
            {/* URL assinada e curta, de outro host: `next/image` exigiria allowlist no build. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f} alt={`${nome} (${i + 1}/${fotos.length})`} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
          </div>
        ))}
      </div>
      {fotos.length > 1 ? (
        <>
          <button type="button" className="cw-flecha" data-paso="-1" aria-label={textos.anterior} onClick={() => ir(atual - 1)}>
            ‹
          </button>
          <button type="button" className="cw-flecha" data-paso="1" aria-label={textos.proxima} onClick={() => ir(atual + 1)}>
            ›
          </button>
          <span className="cw-cuantas" aria-live="polite">
            {atual + 1}/{fotos.length}
          </span>
        </>
      ) : null}
    </div>
  );
}
