"use client";

import * as React from "react";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { ROTULOS_DO_ESTADO, type EstadoDelVehiculo } from "@/lib/catalogo/vehiculo";
import { formatCents } from "@/lib/money";

/**
 * NOVEDADES DEL GRUPO — fork AutoVenta, etapa 4 del stock por fotos.
 *
 * En el grupo del stock también se avisa cuando un auto se vende, se reserva,
 * vuelve a estar disponible o cambia de precio. Cada aviso que la regla
 * entiende (`leerNovedad`, `lib/autoventa/novedades-de-stock.ts`) aparece acá
 * con la unidad propuesta; la persona la confirma o la cambia y aplica, o
 * ignora el aviso. Nada se aplica solo.
 */

export interface NovedadDelGrupo {
  id: string;
  remitente: string | null;
  propio: boolean;
  recibido_en: string;
  texto: string;
  estado: "vendido" | "reservado" | "disponible" | null;
  precio: { cents: number; moneda: "ARS" | "USD" | null } | null;
  unidad_id: string | null;
  por: "respuesta" | "nombre" | null;
}

export interface UnidadParaNovedad {
  id: string;
  nombre: string;
  estado: EstadoDelVehiculo;
  precio_cents: number;
  moneda: "ARS" | "USD";
}

function Novedad({
  novedad,
  unidades,
  ocupado,
  onDecidir,
}: {
  novedad: NovedadDelGrupo;
  unidades: UnidadParaNovedad[];
  ocupado: boolean;
  onDecidir: (cuerpo: Record<string, unknown>, aviso: string) => Promise<void>;
}) {
  const t = useT();
  const [unidadId, setUnidadId] = React.useState(novedad.unidad_id ?? "");
  const unidad = unidades.find((u) => u.id === unidadId) ?? null;
  // Sin moneda escrita ("baja a 28 mil"), vale la de la unidad elegida.
  const moneda = novedad.precio?.moneda ?? unidad?.moneda ?? null;
  const quien = novedad.propio ? t("Deste número") : (novedad.remitente ?? t("Participante"));

  const cambios: string[] = [];
  if (novedad.estado) {
    cambios.push(
      t("Estado: {antes} → {depois}")
        .replace("{antes}", unidad ? t(ROTULOS_DO_ESTADO[unidad.estado]) : "…")
        .replace("{depois}", t(ROTULOS_DO_ESTADO[novedad.estado])),
    );
  }
  if (novedad.precio && moneda) {
    cambios.push(
      t("Preço: {antes} → {depois}")
        .replace("{antes}", unidad ? formatCents(unidad.precio_cents, unidad.moneda) : "…")
        .replace("{depois}", formatCents(novedad.precio.cents, moneda)),
    );
  }
  const sinCambio =
    unidad !== null &&
    (!novedad.estado || novedad.estado === unidad.estado) &&
    (!novedad.precio || (novedad.precio.cents === unidad.precio_cents && moneda === unidad.moneda));

  function aplicar() {
    if (!unidad) return;
    void onDecidir(
      {
        destino: "aplicada",
        mensaje_id: novedad.id,
        producto_id: unidad.id,
        estado: novedad.estado,
        precio: novedad.precio && moneda ? { cents: novedad.precio.cents, moneda } : null,
      },
      t("Novidade aplicada em {unidade}.").replace("{unidade}", unidad.nombre),
    );
  }

  return (
    <li className="rounded-md border p-3" data-testid="grupo-novedad">
      <p className="text-muted-foreground">
        {quien} · {new Date(novedad.recibido_en).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
        {novedad.por === "respuesta" ? ` · ${t("respondendo à foto")}` : null}
      </p>
      <p className="mt-1 whitespace-pre-line">«{novedad.texto}»</p>
      <label className="mt-2 block font-medium" htmlFor={`novedad-unidad-${novedad.id}`}>
        {t("Unidade")}
      </label>
      <select
        id={`novedad-unidad-${novedad.id}`}
        value={unidadId}
        onChange={(e) => setUnidadId(e.target.value)}
        className="mt-1 h-9 w-full max-w-md rounded-md border px-2"
        data-testid="grupo-novedad-unidad"
      >
        <option value="">{t("Escolha a unidade…")}</option>
        {unidades.map((u) => (
          <option key={u.id} value={u.id}>
            {u.nombre} · {t(ROTULOS_DO_ESTADO[u.estado])}
          </option>
        ))}
      </select>
      {novedad.por === "nombre" && unidadId === novedad.unidad_id ? (
        <p className="mt-1 text-muted-foreground">{t("Proposta pelo nome do veículo na mensagem. Confira antes de aplicar.")}</p>
      ) : null}
      {!novedad.unidad_id && !unidadId ? (
        <p className="mt-1 text-muted-foreground">{t("A mensagem não diz de qual veículo fala. Escolha a unidade.")}</p>
      ) : null}
      <ul className="mt-2 list-disc ps-5" data-testid="grupo-novedad-cambios">
        {cambios.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {sinCambio ? <p className="mt-1 text-muted-foreground">{t("A unidade já está assim.")}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" onClick={aplicar} disabled={!unidad || ocupado} data-testid="grupo-novedad-aplicar">
          {t("Aplicar")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void onDecidir({ destino: "ignorada", mensaje_id: novedad.id }, t("Novidade ignorada."))}
          disabled={ocupado}
          data-testid="grupo-novedad-ignorar"
        >
          {t("Ignorar")}
        </Button>
      </div>
    </li>
  );
}

export function NovedadesDelGrupo({
  novedades,
  fuera,
  unidades,
  onDecidida,
}: {
  novedades: NovedadDelGrupo[];
  fuera: number;
  unidades: UnidadParaNovedad[];
  /** Una novedad salió de la lista (y quizá cambió una unidad): recargar. */
  onDecidida: () => void;
}) {
  const t = useT();
  const [ocupado, setOcupado] = React.useState(false);

  async function decidir(cuerpo: Record<string, unknown>, aviso: string) {
    setOcupado(true);
    try {
      await apiClient.post("/api/v1/autoventa/stock-por-whatsapp/novedades", cuerpo);
      toast.success(aviso);
      onDecidida();
    } catch (e) {
      showApiError(e);
    } finally {
      setOcupado(false);
    }
  }

  if (novedades.length === 0) return null;
  return (
    <section className="space-y-2" data-testid="grupo-novedades" aria-labelledby="grupo-novedades-titulo">
      <p id="grupo-novedades-titulo" className="font-medium">
        {t("Novidades do grupo")}
      </p>
      <p className="text-muted-foreground">
        {t("Mensagens do grupo sobre veículos já carregados: vendido, reservado, de volta ao estoque ou preço novo. Confira a unidade e aplique.")}
      </p>
      <ul className="space-y-2">
        {novedades.map((n) => (
          <Novedad key={n.id} novedad={n} unidades={unidades} ocupado={ocupado} onDecidir={decidir} />
        ))}
      </ul>
      {fuera > 0 ? (
        <p className="text-muted-foreground">
          {t("Há mais {n} novidades; elas aparecem conforme você decide estas.").replace("{n}", String(fuera))}
        </p>
      ) : null}
    </section>
  );
}
