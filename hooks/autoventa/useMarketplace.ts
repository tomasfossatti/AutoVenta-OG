// hooks/autoventa/useMarketplace.ts — fork AutoVenta (migration 9918).
"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api/client";
import type { Encuadre, Luz, Resultado } from "@/lib/autoventa/marketplace/reglas";
import type { DetalleDeUnidad, ItemDeLaCola } from "@/lib/autoventa/marketplace/servidor";
import type { Carroceria, Combustible, Transmision } from "@/lib/catalogo/vehiculo";

export type { DetalleDeUnidad, ItemDeLaCola };

export const RAIZ_DE_MARKETPLACE = "/api/v1/autoventa/marketplace";
const clave = ["autoventa", "marketplace"] as const;

export const useColaDeMarketplace = () =>
  useQuery({
    queryKey: [...clave, "cola"],
    queryFn: () => apiClient.get<{ data: { unidades: ItemDeLaCola[] } }>(RAIZ_DE_MARKETPLACE),
    select: (r) => r.data.unidades,
  });

export const useUnidadDeMarketplace = (productId: string) =>
  useQuery({
    queryKey: [...clave, "unidad", productId],
    queryFn: () => apiClient.get<{ data: DetalleDeUnidad }>(`${RAIZ_DE_MARKETPLACE}/${productId}`),
    select: (r) => r.data,
  });

/** Al terminar, salga bien o mal, se vuelve a leer: el 409 trae la versión nueva a la pantalla. */
function useAccion<T>(fn: (e: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: clave }) });
}

export type CambioDeUnidad =
  | {
      accion: "preparar";
      updated_at: string | null;
      descripcion?: string | null;
      portada?: { foto: string | null; encuadre: Encuadre; luz: Luz };
    }
  | { accion: "completar"; carroceria?: Carroceria; combustible?: Combustible; transmision?: Transmision }
  | { accion: "registrar"; updated_at: string | null; estado: Resultado; perfil: string; link: string; motivo: string };

export const useCambiarUnidad = (productId: string) =>
  useAccion((cambio: CambioDeUnidad) => apiClient.patch(`${RAIZ_DE_MARKETPLACE}/${productId}`, cambio));

export const useDarDeBaja = () =>
  useAccion((e: { id: string; updated_at: string }) => apiClient.post(`${RAIZ_DE_MARKETPLACE}/bajas`, e));
