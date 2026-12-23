"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import {
  FILTROS_INICIAIS,
  filtrarUnidades,
  type FiltrosDoCatalogo,
  type Ordem,
} from "@/lib/autoventa/catalogo-web";

import type { UnidadeDaTela } from "./_formato";

interface Textos {
  filtros: string;
  buscar: string;
  todasCondicoes: string;
  zeroKm: string;
  usado: string;
  todasMarcas: string;
  ordenar: string;
  recentes: string;
  menorPreco: string;
  maiorPreco: string;
  anoNovo: string;
  menosKm: string;
  nenhuma: string;
  limpar: string;
  semFoto: string;
  contagem: { um: string; varios: string };
}

const CAMPO =
  "h-10 rounded-md border bg-background px-3 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

export function ListadoDoCatalogo({
  prefixo,
  unidades,
  marcas,
  textos,
}: {
  /** Vazio no subdomínio da agência; `/catalogo/<slug>` no domínio do app. */
  prefixo: string;
  unidades: UnidadeDaTela[];
  marcas: string[];
  textos: Textos;
}) {
  const [filtros, setFiltros] = useState<FiltrosDoCatalogo>(FILTROS_INICIAIS);
  // `filtrarUnidades` trabalha sobre a forma pública; as unidades da tela a
  // estendem, então o resultado volta com os textos já montados.
  const visiveis = useMemo(() => filtrarUnidades(unidades, filtros) as UnidadeDaTela[], [unidades, filtros]);
  const temCondicoes = unidades.some((u) => u.condicion === "0km") && unidades.some((u) => u.condicion === "usado");
  const filtrando =
    filtros.texto !== "" || filtros.condicion !== "todas" || filtros.marca !== "todas" || filtros.ordem !== "recientes";
  const mudar = (parcial: Partial<FiltrosDoCatalogo>) => setFiltros((f) => ({ ...f, ...parcial }));

  return (
    <div className="space-y-5">
      <form
        role="search"
        aria-label={textos.filtros}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto]"
        onSubmit={(e) => e.preventDefault()}
      >
        <input
          type="search"
          value={filtros.texto}
          onChange={(e) => mudar({ texto: e.target.value })}
          placeholder={textos.buscar}
          aria-label={textos.buscar}
          className={`${CAMPO} sm:col-span-2 lg:col-span-1`}
        />
        {temCondicoes ? (
          <select
            aria-label={textos.todasCondicoes}
            value={filtros.condicion}
            onChange={(e) => mudar({ condicion: e.target.value as FiltrosDoCatalogo["condicion"] })}
            className={CAMPO}
          >
            <option value="todas">{textos.todasCondicoes}</option>
            <option value="0km">{textos.zeroKm}</option>
            <option value="usado">{textos.usado}</option>
          </select>
        ) : null}
        {marcas.length > 1 ? (
          <select
            aria-label={textos.todasMarcas}
            value={filtros.marca}
            onChange={(e) => mudar({ marca: e.target.value })}
            className={CAMPO}
          >
            <option value="todas">{textos.todasMarcas}</option>
            {marcas.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : null}
        <select
          aria-label={textos.ordenar}
          value={filtros.ordem}
          onChange={(e) => mudar({ ordem: e.target.value as Ordem })}
          className={CAMPO}
        >
          <option value="recientes">{textos.recentes}</option>
          <option value="precio_asc">{textos.menorPreco}</option>
          <option value="precio_desc">{textos.maiorPreco}</option>
          <option value="anio_desc">{textos.anoNovo}</option>
          <option value="km_asc">{textos.menosKm}</option>
        </select>
      </form>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {visiveis.length} {visiveis.length === 1 ? textos.contagem.um : textos.contagem.varios}
      </p>

      {visiveis.length === 0 ? (
        <div className="rounded-lg border bg-background p-6 text-center">
          <p className="text-muted-foreground">{textos.nenhuma}</p>
          {filtrando ? (
            <button
              type="button"
              onClick={() => setFiltros(FILTROS_INICIAIS)}
              className="mt-3 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted"
            >
              {textos.limpar}
            </button>
          ) : null}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visiveis.map((u) => (
            <li key={u.id}>
              <Link
                href={`${prefixo}/${u.id}`}
                className="group block overflow-hidden rounded-lg border bg-background transition-shadow hover:shadow-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="relative aspect-[4/3] bg-muted">
                  {u.fotos[0] ? (
                    // URL assinada e curta, de outro host: `next/image` exigiria allowlist no build.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={u.fotos[0]}
                      alt={u.nome}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]"
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      {textos.semFoto}
                    </span>
                  )}
                  {u.condicion === "0km" ? (
                    <span className="absolute left-2 top-2 rounded-md bg-background/90 px-2 py-0.5 text-xs font-semibold">
                      {u.condicionTexto}
                    </span>
                  ) : null}
                </div>
                <div className="space-y-1 p-4">
                  <p className="font-medium leading-snug">{u.nome}</p>
                  {u.resumo ? <p className="text-sm text-muted-foreground">{u.resumo}</p> : null}
                  <p className={u.preco_cents !== null ? "pt-1 text-lg font-semibold" : "pt-1 text-sm font-medium"}>
                    {u.precoTexto}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
