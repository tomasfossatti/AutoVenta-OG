// hooks/autoventa/useContenido.ts — fork AutoVenta, F3 (calendario de contenido).
"use client";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api/client";
import type { EstadoDePublicacion, Formato, Problema, Textos } from "@/lib/autoventa/contenido/reglas";

export interface Publicacion extends Textos {
  id: string;
  prevista_para: string;
  formato: Formato;
  pilar: string;
  estado: EstadoDePublicacion;
  comentarios: { texto: string; en: string }[];
  aprobada_en: string | null;
  updated_at: string;
  unidad: string | null;
  avisos: Problema[];
}

export interface SemanaDeContenido {
  semana: string;
  semanas: { actual: string; proxima: string };
  huso: string;
  generacion: { estado: "generando" | "lista" | "fallo"; error: string | null } | null;
  faltantes: string[];
  publicaciones: Publicacion[];
}

const RAIZ = "/api/v1/autoventa/contenido";
const clave = ["autoventa", "contenido"] as const;

export function useSemanaDeContenido(semana: string | null) {
  return useQuery({
    queryKey: [...clave, semana ?? "proxima"],
    queryFn: () => apiClient.get<{ data: SemanaDeContenido }>(semana ? `${RAIZ}?semana=${semana}` : RAIZ),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
    // La generación sigue en el servidor aunque se bloquee el celular.
    refetchInterval: (q) => (q.state.data?.data.generacion?.estado === "generando" ? 4000 : false),
  });
}

/** Al terminar, salga bien o mal, se vuelve a leer: el 409 trae la versión nueva a la pantalla. */
function useAccion<T>(fn: (e: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: clave }) });
}

export const useGenerarSemana = () =>
  useAccion((semana: string) => apiClient.post(RAIZ, { semana }, { timeoutMs: 290_000 }));

export const useCambiarEstado = () =>
  useAccion((e: { id: string; updated_at: string; estado: "aprobada" | "descartada" | "borrador" }) =>
    apiClient.patch(`${RAIZ}/${e.id}`, { updated_at: e.updated_at, estado: e.estado }),
  );

export const useEditarPublicacion = () =>
  useAccion((e: { id: string; updated_at: string; textos: Textos & { prevista_para: string } }) =>
    apiClient.patch(`${RAIZ}/${e.id}`, { updated_at: e.updated_at, textos: e.textos }),
  );

export const useOtraVersion = () =>
  useAccion((e: { id: string; updated_at: string; comentario: string }) =>
    apiClient.post(
      `${RAIZ}/${e.id}/otra-version`,
      { updated_at: e.updated_at, comentario: e.comentario },
      { timeoutMs: 115_000 },
    ),
  );
