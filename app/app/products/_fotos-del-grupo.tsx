"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";

import { NovedadesDelGrupo, type NovedadDelGrupo, type UnidadParaNovedad } from "./_novedades-del-grupo";

/**
 * FOTOS QUE LLEGARON POR EL GRUPO — fork AutoVenta, etapa 3 del stock por fotos.
 *
 * La agencia manda las fotos de cada auto a un grupo de WhatsApp. Con el grupo
 * ligado en Conexiones y elegido acá, las fotos aparecen agrupadas por auto
 * (`agruparEnLotes`, `lib/autoventa/stock-por-whatsapp.ts`). "Cargar este auto"
 * entrega las fotos y el texto a la tarjeta de la etapa 2, que lee, deja
 * revisar y crea la unidad. "Descartar" saca el lote de la lista.
 *
 * Etapa 4: arriba de los lotes, las novedades del grupo sobre autos ya
 * cargados ("vendida", "baja a U$S 28.000"), para aplicar o ignorar.
 */

export interface LoteDelGrupo {
  id: string;
  remitente: string | null;
  propio: boolean;
  recibido_en: string;
  texto: string | null;
  fotos: string[];
  /** Ids de las fotos que el WhatsApp todavía no entregó: no tienen imagen para mostrar. */
  fotos_sin_guardar: string[];
}

interface Estado {
  grupo: { id: string; nombre: string | null; activo: boolean } | null;
  grupos: { id: string; nombre: string | null }[];
  lotes: LoteDelGrupo[];
  lotes_fuera: number;
  novedades: NovedadDelGrupo[];
  novedades_fuera: number;
  unidades: UnidadParaNovedad[];
}

export const urlDeLaFoto = (id: string) => `/api/v1/autoventa/stock-por-whatsapp/fotos/${id}`;

const MINIATURAS = 4;

export function FotosDelGrupo({
  recarga,
  cargando,
  onCargar,
}: {
  /** Cambia cuando la tarjeta terminó con un lote: vuelve a pedir la lista. */
  recarga: number;
  /** Id del lote que la tarjeta está bajando. */
  cargando: string | null;
  onCargar: (lote: LoteDelGrupo) => void;
}) {
  const t = useT();
  const router = useRouter();
  const [estado, setEstado] = React.useState<Estado | null>(null);
  const [fallo, setFallo] = React.useState(false);
  const [eligiendo, setEligiendo] = React.useState(false);
  const [elegido, setElegido] = React.useState("");
  const [guardando, setGuardando] = React.useState(false);
  const [descartando, setDescartando] = React.useState<string | null>(null);
  const [pedido, setPedido] = React.useState(0);

  React.useEffect(() => {
    let vigente = true;
    apiClient
      .get<{ data: Estado }>("/api/v1/autoventa/stock-por-whatsapp")
      .then(({ data }) => {
        if (!vigente) return;
        setEstado(data);
        setFallo(false);
        setElegido(data.grupo?.id ?? data.grupos[0]?.id ?? "");
      })
      .catch(() => {
        if (vigente) setFallo(true);
      });
    return () => {
      vigente = false;
    };
  }, [recarga, pedido]);

  async function guardarGrupo() {
    setGuardando(true);
    try {
      await apiClient.put("/api/v1/autoventa/stock-por-whatsapp", { grupo_id: elegido || null });
      setEligiendo(false);
      setPedido((n) => n + 1);
    } catch (e) {
      showApiError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function descartar(lote: LoteDelGrupo) {
    if (!window.confirm(t("Descartar estas fotos? Elas saem da lista e não viram unidade."))) return;
    setDescartando(lote.id);
    try {
      await apiClient.post("/api/v1/autoventa/stock-por-whatsapp/lotes", { destino: "descartada", mensajes: lote.fotos });
      toast.success(t("Fotos descartadas."));
      setPedido((n) => n + 1);
    } catch (e) {
      showApiError(e);
    } finally {
      setDescartando(null);
    }
  }

  if (fallo) {
    return (
      <p className="mt-3 text-muted-foreground" data-testid="grupo-stock-fallo">
        {t("Não foi possível carregar as fotos do grupo.")}
      </p>
    );
  }
  if (!estado) return null;

  const nombreDe = (g: { nombre: string | null }) => g.nombre ?? t("Grupo sem nome");

  // Sin grupos ligados: decir dónde se liga, sin selector vacío.
  if (!estado.grupo && estado.grupos.length === 0) {
    return (
      <p className="mt-3 rounded-md border border-dashed p-3 text-muted-foreground" data-testid="grupo-stock-sin-grupos">
        {t(
          "Recebe o estoque num grupo de WhatsApp? Quem administra a conta liga o grupo em Conexões (botão Grupos do número) e você o escolhe aqui: as fotos que chegarem aparecem prontas para carregar.",
        )}
      </p>
    );
  }

  if (!estado.grupo || eligiendo) {
    return (
      <div className="mt-3 rounded-md border p-3" data-testid="grupo-stock-elegir">
        <label htmlFor="grupo-stock-select" className="block font-medium">
          {t("Grupo onde chega o estoque")}
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <select
            id="grupo-stock-select"
            value={elegido}
            onChange={(e) => setElegido(e.target.value)}
            className="h-9 rounded-md border px-2"
            data-testid="grupo-stock-select"
          >
            {estado.grupos.map((g) => (
              <option key={g.id} value={g.id}>
                {nombreDe(g)}
              </option>
            ))}
            {estado.grupo ? <option value="">{t("Nenhum")}</option> : null}
          </select>
          <Button onClick={() => void guardarGrupo()} disabled={guardando} data-testid="grupo-stock-guardar">
            {t(guardando ? "Salvando…" : "Usar este grupo")}
          </Button>
          {eligiendo ? (
            <Button variant="ghost" onClick={() => setEligiendo(false)} disabled={guardando}>
              {t("Cancelar")}
            </Button>
          ) : null}
        </div>
        <p className="mt-2 text-muted-foreground">
          {t("Só aparecem os grupos ligados em Conexões. As fotos desse grupo ficam prontas para carregar aqui.")}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2" data-testid="grupo-stock">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">
          {t("Fotos do grupo")} «{nombreDe(estado.grupo)}»
        </p>
        <Button variant="ghost" size="sm" onClick={() => setEligiendo(true)} data-testid="grupo-stock-cambiar">
          {t("Trocar o grupo")}
        </Button>
      </div>
      {!estado.grupo.activo ? (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900" data-testid="grupo-stock-apagado">
          {t("Este grupo foi desligado em Conexões e as fotos novas não chegam. Peça a quem administra a conta para ligá-lo de novo.")}
        </p>
      ) : null}
      <NovedadesDelGrupo
        novedades={estado.novedades}
        fuera={estado.novedades_fuera}
        unidades={estado.unidades}
        onDecidida={() => {
          setPedido((n) => n + 1);
          // La lista de unidades de la página es del servidor: el estado o el precio cambió.
          router.refresh();
        }}
      />
      {estado.lotes.length === 0 ? (
        <p className="text-muted-foreground" data-testid="grupo-stock-vacio">
          {t("Nenhuma foto nova no grupo. Quando mandarem fotos de um veículo, elas aparecem aqui.")}
        </p>
      ) : (
        <ul className="space-y-2" data-testid="grupo-stock-lotes">
          {estado.lotes.map((lote) => {
            const listas = lote.fotos.length - lote.fotos_sin_guardar.length;
            const quien = lote.propio ? t("Deste número") : (lote.remitente ?? t("Participante"));
            return (
              <li key={lote.id} className="rounded-md border p-3" data-testid="grupo-stock-lote">
                <div className="flex flex-wrap gap-2">
                  {lote.fotos.slice(0, MINIATURAS).map((f, i) =>
                    lote.fotos_sin_guardar.includes(f) ? (
                      <span
                        key={f}
                        className="flex h-16 w-20 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground"
                        data-testid="grupo-stock-foto-llegando"
                      >
                        {t("Chegando…")}
                      </span>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element -- bytes autenticados de una ruta propia, sin optimizador
                      <img
                        key={f}
                        src={urlDeLaFoto(f)}
                        alt={t("Foto {n}").replace("{n}", String(i + 1))}
                        className="h-16 w-20 rounded-md border bg-muted object-cover"
                      />
                    ),
                  )}
                  {lote.fotos.length > MINIATURAS ? (
                    <span className="flex h-16 w-20 items-center justify-center rounded-md border text-muted-foreground">
                      +{lote.fotos.length - MINIATURAS}
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-muted-foreground">
                  {quien} · {new Date(lote.recibido_en).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })} ·{" "}
                  {lote.fotos.length === 1 ? t("1 foto") : t("{n} fotos").replace("{n}", String(lote.fotos.length))}
                </p>
                {lote.texto ? <p className="mt-1 line-clamp-2 whitespace-pre-line">{lote.texto}</p> : null}
                {lote.fotos_sin_guardar.length > 0 ? (
                  <p className="mt-1 text-amber-800">
                    {lote.fotos_sin_guardar.length === 1
                      ? t("1 foto ainda está chegando do WhatsApp.")
                      : t("{n} fotos ainda estão chegando do WhatsApp.").replace("{n}", String(lote.fotos_sin_guardar.length))}
                  </p>
                ) : null}
                {lote.fotos.length > 5 ? (
                  <p className="mt-1 text-muted-foreground">{t("Só as 5 primeiras fotos vão para a unidade.")}</p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => onCargar(lote)}
                    disabled={listas === 0 || cargando !== null || descartando !== null}
                    data-testid="grupo-stock-cargar"
                  >
                    {t(cargando === lote.id ? "Trazendo as fotos…" : "Carregar este veículo")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void descartar(lote)}
                    disabled={cargando !== null || descartando !== null}
                    data-testid="grupo-stock-descartar"
                  >
                    {t("Descartar")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {estado.lotes_fuera > 0 ? (
        <p className="text-muted-foreground">
          {t("Há mais {n} lotes; eles aparecem conforme você carrega ou descarta estes.").replace("{n}", String(estado.lotes_fuera))}
        </p>
      ) : null}
    </div>
  );
}
