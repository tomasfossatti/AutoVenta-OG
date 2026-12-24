// hooks/autoventa/useFinanciacion.ts — fork AutoVenta.
"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api/client";
import type { Envio } from "@/lib/autoventa/precalificacion/resolver";
import type {
  CambioDePrecalificacion,
  EstadoDePrecalificacion,
  ResultadoDePrecalificacion,
} from "@/lib/autoventa/precalificacion/resultado";

export interface CotizacionDelNegocio {
  id: string;
  unidad: string;
  fuente: "simulado" | "decreditos";
  monto_cents: number;
  maximo_cents: number;
  cuotas: { plazo: number; cuotas_cents: number[] }[];
  created_at: string;
}

export interface PrecalificacionDelNegocio {
  id: string;
  estado: EstadoDePrecalificacion;
  resultado: ResultadoDePrecalificacion | null;
  conversation_id: string | null;
  cotizacion_id: string | null;
  consentimiento_en: string;
  resuelta_en: string | null;
  envio_fallido: boolean;
  created_at: string;
}

const chave = (leadId: string) => ["autoventa", "financiacion", leadId] as const;

export function useFinanciacion(leadId: string) {
  return useQuery({
    queryKey: chave(leadId),
    queryFn: () =>
      apiClient.get<{ data: { cotizaciones: CotizacionDelNegocio[]; precalificaciones: PrecalificacionDelNegocio[] } }>(
        `/api/v1/leads/${leadId}/financiacion`,
      ),
    select: (res) => res.data,
  });
}

export function useCambiarPrecalificacion(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, cambio }: { id: string; cambio: CambioDePrecalificacion }) =>
      apiClient.patch<{ data: { envio: Envio } }>(`/api/v1/leads/${leadId}/financiacion/${id}`, cambio),
    onSettled: () => qc.invalidateQueries({ queryKey: chave(leadId) }),
  });
}

/** Sin caché a propósito: el DNI no queda guardado en el navegador. */
export function useVerDni(leadId: string) {
  return useMutation({
    gcTime: 0,
    mutationFn: (id: string) => apiClient.post<{ data: { dni: string } }>(`/api/v1/leads/${leadId}/financiacion/${id}`, {}),
  });
}
