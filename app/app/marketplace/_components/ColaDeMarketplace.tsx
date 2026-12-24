"use client";

/** La lista de unidades en tres grupos y, al lado, la que se está publicando (fork AutoVenta, 9918). */
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useColaDeMarketplace, type ItemDeLaCola } from "@/hooks/autoventa/useMarketplace";
import { useT } from "@/hooks/i18n/useT";
import type { Grupo } from "@/lib/autoventa/marketplace/reglas";
import { ROTULOS_DO_ESTADO } from "@/lib/catalogo/vehiculo";
import { cn } from "@/lib/utils";

import { DarDeBaja } from "./DarDeBaja";
import { DetalleDeLaUnidad } from "./DetalleDeLaUnidad";
import { ESTADO } from "./estado";

const GRUPOS: { grupo: Grupo; titulo: string; vacio: string | null }[] = [
  { grupo: "baja", titulo: "Para remover do Facebook", vacio: null },
  { grupo: "publicar", titulo: "Para publicar", vacio: "Não há unidades disponíveis por publicar." },
  { grupo: "publicadas", titulo: "Publicadas", vacio: "Ainda não há publicações registradas." },
];

export function ColaDeMarketplace({ puedeEditarStock }: { puedeEditarStock: boolean }) {
  const t = useT();
  const { data, isLoading, refetch } = useColaDeMarketplace();
  const [elegida, setElegida] = useState<string | null>(null);

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  // Solo sin datos: una relectura que falla no puede llevarse lo que se está escribiendo.
  if (!data) {
    return (
      <div className="max-w-3xl rounded-md border p-4 text-sm" role="alert">
        <p>{t("Não foi possível carregar as publicações.")}</p>
        <Button className="mt-3" variant="outline" onClick={() => void refetch()}>
          {t("Tentar de novo")}
        </Button>
      </div>
    );
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        {GRUPOS.map(({ grupo, titulo, vacio }) => {
          const items = data.filter((u) => u.grupo === grupo);
          if (items.length === 0 && !vacio) return null;
          return (
            <section key={grupo} data-testid={`marketplace-${grupo}`}>
              <h2 className="text-sm font-semibold">
                {t(titulo)} <span className="font-normal text-muted-foreground">({items.length})</span>
              </h2>
              {items.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">{t(vacio!)}</p>
              ) : (
                <ul className="mt-2 flex flex-col gap-2">
                  {items.map((u) => (
                    <li key={u.registro_id ?? u.product_id}>
                      <Fila unidad={u} abierta={u.product_id !== null && u.product_id === elegida} abrir={setElegida} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      {elegida ? (
        <DetalleDeLaUnidad key={elegida} productId={elegida} puedeEditarStock={puedeEditarStock} />
      ) : (
        <p className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
          {t("Escolha uma unidade da lista para preparar a publicação.")}
        </p>
      )}
    </div>
  );
}

function Fila({ unidad: u, abierta, abrir }: { unidad: ItemDeLaCola; abierta: boolean; abrir: (id: string) => void }) {
  const t = useT();
  const motivo =
    u.en_stock === "borrada" ? t("Apagada do estoque") : u.en_stock === "oculta" ? t("Oculta no estoque") : t(ROTULOS_DO_ESTADO[u.en_stock]);
  const cuerpo = (
    <>
      {u.foto ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL firmada del Storage, vence en una hora
        <img src={u.foto} alt="" className="h-14 w-[74px] shrink-0 rounded-sm object-cover" />
      ) : (
        <span className="flex h-14 w-[74px] shrink-0 items-center justify-center rounded-sm bg-muted text-xs text-muted-foreground">
          {t("Sem foto")}
        </span>
      )}
      <span className="flex min-w-0 flex-col items-start gap-1">
        <span className="line-clamp-2 text-sm font-medium">{u.titulo}</span>
        {u.grupo === "baja" ? (
          <Badge variant="warning">{motivo}</Badge>
        ) : u.grupo === "publicar" && u.faltan > 0 ? (
          <Badge variant="warning">{t("Faltam dados")}</Badge>
        ) : (
          <Badge variant={ESTADO[u.estado].variante}>{t(ESTADO[u.estado].rotulo)}</Badge>
        )}
      </span>
    </>
  );

  return (
    <article className={cn("rounded-md border", abierta && "border-accent bg-accent-soft")}>
      {u.product_id ? (
        <button
          type="button"
          className="flex w-full items-center gap-3 p-2 text-left"
          aria-pressed={abierta}
          onClick={() => abrir(u.product_id!)}
        >
          {cuerpo}
        </button>
      ) : (
        <div className="flex items-center gap-3 p-2">{cuerpo}</div>
      )}
      {u.grupo === "baja" ? (
        <div className="flex flex-wrap items-center gap-2 border-t p-2">
          {u.link ? (
            <Button asChild size="sm" variant="outline">
              <a href={u.link} target="_blank" rel="noopener noreferrer">
                {t("Abrir no Facebook")}
              </a>
            </Button>
          ) : null}
          <DarDeBaja id={u.registro_id!} updatedAt={u.updated_at!} titulo={u.titulo} />
          <p className="w-full text-xs text-muted-foreground">
            {t("Perfil")}: {u.perfil}
          </p>
        </div>
      ) : null}
    </article>
  );
}
