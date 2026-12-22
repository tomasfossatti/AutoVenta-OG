"use client";

import { useState } from "react";

/** A galeria da ficha: foto grande, setas e miniaturas. Sem biblioteca. */
export function GaleriaDaUnidade({
  fotos,
  nome,
  textos,
}: {
  fotos: string[];
  nome: string;
  textos: { anterior: string; proxima: string; ver: string; semFoto: string };
}) {
  const [atual, setAtual] = useState(0);

  if (fotos.length === 0) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center rounded-lg border bg-muted text-muted-foreground">
        {textos.semFoto}
      </div>
    );
  }

  const ir = (passo: number) => setAtual((i) => (i + passo + fotos.length) % fotos.length);
  const seta =
    "absolute top-1/2 -translate-y-1/2 rounded-full bg-background/90 px-3 py-1.5 text-lg font-semibold shadow-sm hover:bg-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg border bg-muted">
        {/* URL assinada e curta, de outro host: `next/image` exigiria allowlist no build. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={fotos[atual]} alt={`${nome} (${atual + 1}/${fotos.length})`} className="h-full w-full object-cover" />
        {fotos.length > 1 ? (
          <>
            <button type="button" aria-label={textos.anterior} onClick={() => ir(-1)} className={`${seta} left-2`}>
              ‹
            </button>
            <button type="button" aria-label={textos.proxima} onClick={() => ir(1)} className={`${seta} right-2`}>
              ›
            </button>
          </>
        ) : null}
      </div>
      {fotos.length > 1 ? (
        <ul className="flex gap-2 overflow-x-auto">
          {fotos.map((f, i) => (
            <li key={f} className="shrink-0">
              <button
                type="button"
                aria-label={`${textos.ver} ${i + 1}`}
                aria-current={i === atual}
                onClick={() => setAtual(i)}
                className={`block h-16 w-20 overflow-hidden rounded-md border-2 ${i === atual ? "border-primary" : "border-transparent"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f} alt="" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
