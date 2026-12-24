"use client";

/**
 * O FINANCIAMENTO NO DOSSIÊ — fork AutoVenta (migrations 9915 e 9916).
 *
 * As cuotas que o assistente informou e a pré-qualificação que o cliente
 * autorizou. Vendedor (`agent`+) vê o DNI, faz a consulta na web da financeira e
 * carrega o resultado; a tela mostra antes a mensagem exata que o cliente vai
 * receber. "Não aprovada" não manda nada. Quem barra é a rota.
 */
import { useState } from "react";

import {
  useCambiarPrecalificacion,
  useFinanciacion,
  useVerDni,
  type CotizacionDelNegocio,
  type PrecalificacionDelNegocio,
} from "@/hooks/autoventa/useFinanciacion";
import { useT } from "@/hooks/i18n/useT";
import {
  RESULTADOS,
  ROTULOS_DEL_RESULTADO,
  mensajeDelResultado,
  sigueAbierta,
  type CambioDePrecalificacion,
  type ResultadoDePrecalificacion,
} from "@/lib/autoventa/precalificacion/resultado";
import { formatCents } from "@/lib/money";

const BOTAO_PRIMARIO = "h-8 rounded-md bg-accent px-3 text-xs font-medium text-accent-foreground disabled:opacity-60";
const BOTAO = "h-8 rounded-md border px-3 text-xs font-medium disabled:opacity-60";

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });

export function FinanciacionDelNegocio({ leadId, podeCarregar }: { leadId: string; podeCarregar: boolean }) {
  const t = useT();
  const { data, isLoading, isError } = useFinanciacion(leadId);
  if (isLoading) return <p className="text-xs text-text-muted">{t("Carregando…")}</p>;
  if (isError || !data) return <p className="text-xs text-destructive">{t("Não foi possível carregar o financiamento.")}</p>;

  const [cotizacion] = data.cotizaciones;
  const [atual, ...anteriores] = data.precalificaciones;
  const unidadDe = (p: PrecalificacionDelNegocio) => data.cotizaciones.find((c) => c.id === p.cotizacion_id)?.unidad ?? null;

  return (
    <div className="flex flex-col gap-3" data-testid="financiacion-del-negocio">
      {cotizacion ? (
        <CartaoDaCotizacion cotizacion={cotizacion} />
      ) : (
        <p className="text-sm text-text-muted">{t("O assistente ainda não cotizou parcelas para este cliente.")}</p>
      )}
      {atual && <CartaoDaPrecalificacion key={atual.id} leadId={leadId} p={atual} unidad={unidadDe(atual)} podeCarregar={podeCarregar} />}
      {anteriores.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-text-muted">
            {t("Consultas anteriores")} ({anteriores.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-1">
            {anteriores.map((p) => (
              <li key={p.id}>
                {dataCurta(p.created_at)}: {p.resultado && p.estado === "resuelta" ? t(ROTULOS_DEL_RESULTADO[p.resultado]) : t("Cancelada")}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function CartaoDaCotizacion({ cotizacion }: { cotizacion: CotizacionDelNegocio }) {
  const t = useT();
  const pesos = (cents: number) => formatCents(cents, "ARS");
  return (
    <div className="rounded-md border bg-surface p-3" data-testid="financiacion-cotizacion">
      <p className="text-sm font-medium">{cotizacion.unidad}</p>
      <p className="text-xs text-text-muted">
        {t("Valor a financiar")}: {pesos(cotizacion.monto_cents)} · {dataCurta(cotizacion.created_at)}
        {cotizacion.fuente === "simulado" && ` · ${t("Valores de teste")}`}
      </p>
      {cotizacion.cuotas.length === 0 ? (
        <p className="mt-2 text-xs">
          {t("Pediu mais do que o máximo financiável")}: {pesos(cotizacion.maximo_cents)}
        </p>
      ) : (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {cotizacion.cuotas.map((c) => (
            <div key={c.plazo} className="contents">
              <dt className="text-text-muted">
                {c.plazo} {t("meses")}
              </dt>
              <dd className="tabular-nums">{[...new Set([Math.min(...c.cuotas_cents), Math.max(...c.cuotas_cents)])].map(pesos).join(" a ")}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function CartaoDaPrecalificacion({
  leadId,
  p,
  unidad,
  podeCarregar,
}: {
  leadId: string;
  p: PrecalificacionDelNegocio;
  unidad: string | null;
  podeCarregar: boolean;
}) {
  const t = useT();
  const cambiar = useCambiarPrecalificacion(leadId);
  const verDni = useVerDni(leadId);
  const [resultado, setResultado] = useState<ResultadoDePrecalificacion | "">("");

  const enviar = (cambio: CambioDePrecalificacion) => cambiar.mutate({ id: p.id, cambio }, { onSuccess: () => setResultado("") });
  const abierta = sigueAbierta(p);
  const mensaje = resultado ? mensajeDelResultado(resultado, unidad) : null;
  const erro = cambiar.error ?? verDni.error;
  const titulo =
    p.estado === "cancelada"
      ? t("Cancelada")
      : p.resultado
        ? t(ROTULOS_DEL_RESULTADO[p.resultado])
        : t("Falta fazer a consulta na financeira");

  return (
    <div className="flex flex-col gap-3 rounded-md border bg-surface p-3" data-testid="precalificacion" data-estado={p.estado} data-resultado={p.resultado ?? ""}>
      <div>
        <p className="text-sm font-medium">
          {t("Pré-qualificação")}: {titulo}
        </p>
        <p className="text-xs text-text-muted">
          {t("O cliente autorizou a consulta em")} {dataCurta(p.consentimiento_en)}
          {p.conversation_id && (
            <>
              {" · "}
              <a className="underline" href={`/app/inbox/${p.conversation_id}`}>
                {t("Ver conversa")}
              </a>
            </>
          )}
        </p>
      </div>

      {p.resultado === "no_aprobada" && (
        <p className="text-xs">{t("O cliente não recebeu nenhuma mensagem. Fale com ele e ofereça outra opção.")}</p>
      )}

      {p.envio_fallido && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive" data-testid="precalificacion-envio-fallido">
          {t("A mensagem com o resultado não chegou ao cliente.")}
          {podeCarregar && (
            <button type="button" className={BOTAO} disabled={cambiar.isPending} onClick={() => enviar({ accion: "reenviar" })}>
              {t("Enviar de novo")}
            </button>
          )}
        </div>
      )}

      {podeCarregar && abierta && (
        <>
          <div className="text-sm">
            {verDni.data ? (
              <span data-testid="precalificacion-dni">DNI {verDni.data.data.dni}</span>
            ) : (
              <button type="button" className={BOTAO} disabled={verDni.isPending} onClick={() => verDni.mutate(p.id)} data-testid="precalificacion-ver-dni">
                {t("Ver DNI")}
              </button>
            )}
          </div>
          <label className="text-sm">
            {t("Resultado da financeira")}
            <select
              value={resultado}
              onChange={(e) => setResultado(e.target.value as ResultadoDePrecalificacion | "")}
              className="mt-1 h-9 w-full rounded-md border bg-background px-3 text-sm"
              disabled={cambiar.isPending}
              data-testid="precalificacion-resultado"
            >
              <option value="">{t("Escolha o resultado")}</option>
              {RESULTADOS.filter((r) => r !== p.resultado).map((r) => (
                <option key={r} value={r}>
                  {t(ROTULOS_DEL_RESULTADO[r])}
                </option>
              ))}
            </select>
          </label>
          {resultado && (
            <p className="rounded-md border border-dashed p-2 text-xs" data-testid="precalificacion-vista-previa">
              {mensaje ? (
                <>
                  <span className="text-text-muted">{t("O cliente vai receber")}:</span> {mensaje}
                </>
              ) : (
                t("O cliente não vai receber nenhuma mensagem. Fale com ele e ofereça outra opção.")
              )}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={BOTAO_PRIMARIO}
              disabled={!resultado || cambiar.isPending}
              onClick={() => resultado && enviar({ accion: "resolver", resultado })}
              data-testid="precalificacion-guardar"
            >
              {mensaje ? t("Salvar e avisar o cliente") : t("Salvar resultado")}
            </button>
            <button type="button" className={BOTAO} disabled={cambiar.isPending} onClick={() => enviar({ accion: "cancelar" })} data-testid="precalificacion-cancelar">
              {t("Cancelar pedido")}
            </button>
          </div>
        </>
      )}
      {erro && (
        <p role="alert" className="text-xs text-destructive">
          {erro.message}
        </p>
      )}
    </div>
  );
}
