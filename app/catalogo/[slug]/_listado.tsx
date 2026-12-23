"use client";

import { useMemo, useState } from "react";

import {
  FILTROS_INICIAIS,
  filtrarUnidades,
  type FiltrosDoCatalogo,
  type Ordem,
} from "@/lib/autoventa/catalogo-web";

import type { UnidadeDaTela } from "./_formato";
import { TarjetaDaUnidade } from "./_tarjeta";

interface Textos {
  titulo: string;
  promessa: string;
  filtros: string;
  buscar: string;
  ejemploDeBusca: string;
  zeroKm: string;
  usado: string;
  todas: string;
  ordenar: string;
  recentes: string;
  menorPreco: string;
  maiorPreco: string;
  anoNovo: string;
  menosKm: string;
  nenhuma: string;
  limpar: string;
  contagem: { um: string; varios: string };
}

/** Quantas fotos já se veem ao abrir: essas não esperam a rolagem para carregar. */
const FOTOS_SEM_ESPERA = 3;

export function ListadoDoCatalogo({
  prefixo,
  unidades,
  marcas,
  textos,
  cartao,
}: {
  /** Vazio no subdomínio da agência; `/catalogo/<slug>` no domínio do app. */
  prefixo: string;
  unidades: UnidadeDaTela[];
  marcas: string[];
  textos: Textos;
  cartao: { semFoto: string; consultar: string; fotos: string };
}) {
  const [filtros, setFiltros] = useState<FiltrosDoCatalogo>(FILTROS_INICIAIS);
  // `filtrarUnidades` trabalha sobre a forma pública; as unidades da tela a
  // estendem, então o resultado volta com os textos já montados.
  const visiveis = useMemo(() => filtrarUnidades(unidades, filtros) as UnidadeDaTela[], [unidades, filtros]);
  const temCondicoes = unidades.some((u) => u.condicion === "0km") && unidades.some((u) => u.condicion === "usado");
  const temMarcas = marcas.length > 1;
  const mudar = (parcial: Partial<FiltrosDoCatalogo>) => setFiltros((f) => ({ ...f, ...parcial }));
  const semFiltro = filtros.condicion === "todas" && filtros.marca === "todas";

  return (
    <>
      <div className="cw-portada">
        <div className="cw-ancho">
          <div>
            <h1>{textos.titulo}</h1>
            <p>{textos.promessa}</p>
          </div>
          <form role="search" aria-label={textos.filtros} className="cw-buscar" onSubmit={(e) => e.preventDefault()}>
            <input
              type="search"
              value={filtros.texto}
              onChange={(e) => mudar({ texto: e.target.value })}
              placeholder={textos.ejemploDeBusca}
              aria-label={textos.buscar}
              enterKeyHint="search"
            />
            <select
              aria-label={textos.ordenar}
              value={filtros.ordem}
              onChange={(e) => mudar({ ordem: e.target.value as Ordem })}
            >
              <option value="recientes">{textos.recentes}</option>
              <option value="precio_asc">{textos.menorPreco}</option>
              <option value="precio_desc">{textos.maiorPreco}</option>
              <option value="anio_desc">{textos.anoNovo}</option>
              <option value="km_asc">{textos.menosKm}</option>
            </select>
          </form>
        </div>
      </div>

      <div className="cw-ancho">
        {temCondicoes || temMarcas ? (
          <div className="cw-filtros" role="group" aria-label={textos.filtros}>
            <button type="button" aria-pressed={semFiltro} onClick={() => mudar({ condicion: "todas", marca: "todas" })}>
              {textos.todas}
            </button>
            {temCondicoes
              ? ([["0km", textos.zeroKm], ["usado", textos.usado]] as const).map(([valor, rotulo]) => (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={filtros.condicion === valor}
                    onClick={() => mudar({ condicion: filtros.condicion === valor ? "todas" : valor })}
                  >
                    {rotulo}
                  </button>
                ))
              : null}
            {temMarcas
              ? marcas.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={filtros.marca === m}
                    onClick={() => mudar({ marca: filtros.marca === m ? "todas" : m })}
                  >
                    {m}
                  </button>
                ))
              : null}
          </div>
        ) : null}

        <p className="cw-cuenta" aria-live="polite">
          {visiveis.length} {visiveis.length === 1 ? textos.contagem.um : textos.contagem.varios}
        </p>

        {visiveis.length === 0 ? (
          <div className="cw-aviso">
            <p>{textos.nenhuma}</p>
            <button type="button" className="cw-boton" onClick={() => setFiltros(FILTROS_INICIAIS)}>
              {textos.limpar}
            </button>
          </div>
        ) : (
          <ul className="cw-grilla">
            {visiveis.map((u, i) => (
              <TarjetaDaUnidade key={u.id} prefixo={prefixo} unidade={u} textos={cartao} adiarFoto={i >= FOTOS_SEM_ESPERA} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
