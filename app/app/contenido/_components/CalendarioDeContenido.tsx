"use client";

/** La semana de publicaciones, con una tarjeta por cada una (fork AutoVenta, F3). */
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGenerarSemana, useSemanaDeContenido } from "@/hooks/autoventa/useContenido";
import { useT } from "@/hooks/i18n/useT";
import { sumarDias } from "@/lib/autoventa/contenido/reglas";

import { PublicarEnInstagram } from "./PublicarEnInstagram";
import { TarjetaDePublicacion } from "./TarjetaDePublicacion";

const FALTANTE: Record<string, string> = {
  "marca.tono": "Tom de voz em uma frase",
  "contenido.pilares": "Pilares de conteúdo",
  "contenido.formatos": "Formatos permitidos",
  "contenido.publicaciones_por_semana": "Publicações por semana",
  "contenido.quien_aprueba": "Quem aprova as publicações",
};

const corta = (dia: string) =>
  new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${dia}T00:00:00Z`),
  );

export function CalendarioDeContenido({ puedeEditar, puedeAprobar }: { puedeEditar: boolean; puedeAprobar: boolean }) {
  const t = useT();
  const [elegida, setElegida] = useState<string | null>(null);
  const { data, isLoading, refetch } = useSemanaDeContenido(elegida);
  const generar = useGenerarSemana();

  if (isLoading) return <Skeleton className="h-40 w-full max-w-3xl" />;
  // Solo sin datos: una relectura que falla (mala señal) no puede llevarse lo que se está editando.
  if (!data) {
    return (
      <div className="max-w-3xl rounded-md border p-4 text-sm" role="alert">
        <p>{t("Não foi possível carregar o conteúdo.")}</p>
        <Button className="mt-3" variant="outline" onClick={() => void refetch()}>
          {t("Tentar de novo")}
        </Button>
      </div>
    );
  }

  const { semana, semanas, generacion, faltantes, publicaciones, huso } = data;
  const generando = generar.isPending || generacion?.estado === "generando";
  // Las de una unidad nueva entran solas: no cuentan como la semana ya escrita.
  const vivas = publicaciones.filter((p) => p.estado !== "descartada" && p.origen === "semana");
  const sePuedeGenerar =
    puedeEditar && vivas.length === 0 && faltantes.length === 0 && (semana === semanas.actual || semana === semanas.proxima);

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <nav className="flex flex-wrap items-center gap-2" aria-label={t("Semana")}>
        {[
          // La pantalla abre en la próxima, y una unidad nueva suele salir en esta: el número avisa que hay algo.
          { dia: semanas.actual, rotulo: t("Esta semana") + (data.por_revisar ? ` (${data.por_revisar})` : "") },
          { dia: semanas.proxima, rotulo: t("Próxima semana") },
        ].map(({ dia, rotulo }) => (
          <Button
            key={dia}
            type="button"
            className="min-h-11"
            variant={dia === semana ? "secondary" : "ghost"}
            aria-pressed={dia === semana}
            onClick={() => setElegida(dia)}
          >
            {rotulo}
          </Button>
        ))}
        <span className="text-sm text-muted-foreground">
          {corta(semana)} – {corta(sumarDias(semana, 6))}
        </span>
      </nav>

      {faltantes.length > 0 ? (
        <section className="rounded-md border p-4 text-sm">
          <h2 className="font-semibold">{t("Complete a ficha da agência para gerar o conteúdo.")}</h2>
          <p className="mt-1 text-muted-foreground">
            {t("Falta completar")}: {faltantes.map((f) => t(FALTANTE[f] ?? f)).join(", ")}
          </p>
          <Button asChild variant="outline" className="mt-3 min-h-11">
            <Link href="/app/settings/ficha-de-la-agencia">{t("Abrir a ficha")}</Link>
          </Button>
        </section>
      ) : null}

      {generando ? (
        <p className="rounded-md border p-4 text-sm" role="status">
          {t("Escrevendo as publicações da semana. Demora até dois minutos e continua mesmo se você sair da tela.")}
        </p>
      ) : generacion?.estado === "fallo" && vivas.length === 0 ? (
        <p className="rounded-md border border-destructive/40 p-4 text-sm text-destructive" role="alert">
          {generacion.error ?? t("Não foi possível gerar o conteúdo. Tente de novo em alguns minutos.")}
        </p>
      ) : null}

      {!generando && vivas.length === 0 && faltantes.length === 0 ? (
        <section className="rounded-md border border-dashed p-6 text-sm">
          <p>{t("Ainda não há publicações nesta semana.")}</p>
          <p className="mt-1 text-muted-foreground">
            {t("As da próxima semana são criadas sozinhas no domingo à tarde.")}
          </p>
          {sePuedeGenerar ? (
            <Button
              className="mt-4 min-h-11"
              onClick={() =>
                generar.mutate(semana, {
                  onSuccess: () => toast.success(t("Semana pronta para revisar.")),
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              {t("Gerar semana")}
            </Button>
          ) : null}
        </section>
      ) : null}

      <ul className="flex flex-col gap-3">
        {publicaciones.map((p) => (
          <li key={p.id}>
            <TarjetaDePublicacion
              publicacion={p}
              semana={semana}
              huso={huso}
              puedeEditar={puedeEditar}
              puedeAprobar={puedeAprobar}
            />
          </li>
        ))}
      </ul>

      {puedeAprobar ? <PublicarEnInstagram config={data.publicacion} /> : null}
    </div>
  );
}
