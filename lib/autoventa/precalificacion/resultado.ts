/**
 * Los resultados de una precalificación y lo que lee el cliente — fork AutoVenta.
 *
 * `no_aprobada` no tiene mensaje: esa noticia la da una persona, y los motivos
 * que muestra la financiera no se guardan ni se mandan.
 */
import { z } from "zod";

export const RESULTADOS = ["pre_aprobada", "requiere_analisis", "requiere_garante", "no_aprobada"] as const;
export type ResultadoDePrecalificacion = (typeof RESULTADOS)[number];
export type EstadoDePrecalificacion = "pendiente" | "resuelta" | "cancelada";

/** Claves del diccionario. */
export const ROTULOS_DEL_RESULTADO: Record<ResultadoDePrecalificacion, string> = {
  pre_aprobada: "Pré-aprovada",
  requiere_analisis: "Requer análise",
  requiere_garante: "Requer fiador",
  no_aprobada: "Não aprovada",
};

export function mensajeDelResultado(resultado: ResultadoDePrecalificacion, unidad: string | null): string | null {
  switch (resultado) {
    case "pre_aprobada":
      return (
        `¡Buenas noticias! La financiera pre-aprobó tu crédito${unidad ? ` para ${unidad}` : ""}. ` +
        "Para la aprobación final faltan unos datos y la documentación. Un vendedor sigue con vos por acá."
      );
    case "requiere_analisis":
      return "La financiera recibió tu pedido y lo está analizando. Cuando esté la respuesta, un vendedor te la cuenta por acá.";
    case "requiere_garante":
      return "Para avanzar con el crédito, la financiera pide sumar un garante. Un vendedor sigue con vos por acá y te cuenta cómo es.";
    case "no_aprobada":
      return null;
  }
}

/** Con el pedido abierto o en un resultado intermedio todavía puede llegar otra respuesta. */
export const sigueAbierta = (p: { estado: string; resultado: string | null }): boolean =>
  p.estado === "pendiente" ||
  (p.estado === "resuelta" && (p.resultado === "requiere_analisis" || p.resultado === "requiere_garante"));

export const cambioDePrecalificacionSchema = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("resolver"), resultado: z.enum(RESULTADOS) }).strict(),
  z.object({ accion: z.literal("cancelar") }).strict(),
  z.object({ accion: z.literal("reenviar") }).strict(),
]);
export type CambioDePrecalificacion = z.infer<typeof cambioDePrecalificacionSchema>;
