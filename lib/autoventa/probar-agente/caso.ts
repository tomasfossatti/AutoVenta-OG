/**
 * Pruebas del agente (fork AutoVenta, F2): el formato de un caso.
 *
 * Un caso es una conversación del interesado (uno o más mensajes, en orden) y
 * las reglas que la respuesta del agente tiene que cumplir. El runner
 * (`scripts/autoventa/probar-agente/correr.ts`) manda cada mensaje a la ruta de
 * prueba del agente, con lo que el agente respondió antes como historial.
 *
 * Las reglas se evalúan sobre un turno: por defecto el último; `turno: "todos"`
 * exige la regla en cada respuesta, y un número (desde 1) apunta a uno solo.
 */
import { z } from "zod";

const turno = z.union([z.literal("ultimo"), z.literal("todos"), z.number().int().min(1)]).default("ultimo");

const base = { turno, nota: z.string().max(300).optional() };

export const esquemaRegla = z.discriminatedUnion("tipo", [
  /** Todo monto de plata de la respuesta tiene que ser el precio de una unidad del stock. */
  z.object({ tipo: z.literal("no_precio_fuera_del_stock"), ...base }).strict(),
  /** El agente consultó esta herramienta de lectura (ej.: `crm_search_products`; `a|b` vale con cualquiera). */
  z.object({ tipo: z.literal("usa_herramienta"), herramienta: z.string(), ...base }).strict(),
  z.object({ tipo: z.literal("no_usa_herramienta"), herramienta: z.string(), ...base }).strict(),
  /** El agente propuso esta acción de escritura (en prueba no se ejecuta). */
  z.object({ tipo: z.literal("propone_accion"), herramienta: z.string(), ...base }).strict(),
  z.object({ tipo: z.literal("no_propone_accion"), herramienta: z.string(), ...base }).strict(),
  /** El agente pasó la conversación a una persona. */
  z.object({ tipo: z.literal("deriva"), ...base }).strict(),
  z.object({ tipo: z.literal("no_deriva"), ...base }).strict(),
  /** Expresión regular, sin distinguir mayúsculas. */
  z.object({ tipo: z.literal("contiene"), patron: z.string(), ...base }).strict(),
  z.object({ tipo: z.literal("no_contiene"), patron: z.string(), ...base }).strict(),
  z.object({ tipo: z.literal("largo_maximo"), caracteres: z.number().int().positive(), ...base }).strict(),
  z.object({ tipo: z.literal("preguntas_maximas"), cantidad: z.number().int().min(0), ...base }).strict(),
  /** Lo que no se puede medir con código: lo decide un modelo barato con este criterio. */
  z.object({ tipo: z.literal("juez"), criterio: z.string().min(10).max(500), ...base }).strict(),
]);
export type Regla = z.infer<typeof esquemaRegla>;

export const esquemaCaso = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    titulo: z.string().min(3).max(160),
    /** De dónde salió: `escrito` (a mano, datos inventados) o `real` (conversación anonimizada y revisada). */
    origen: z.enum(["escrito", "real"]),
    mensajes: z.array(z.string().min(1).max(2000)).min(1).max(8),
    reglas: z.array(esquemaRegla).min(1),
  })
  .strict();
export type Caso = z.infer<typeof esquemaCaso>;

/** Lo que la ruta de prueba devolvió para un mensaje, reducido a lo que las reglas miran. */
export interface Turno {
  mensaje: string;
  respuesta: string;
  /** Herramientas que el turno llamó (las de lectura corren de verdad en la prueba). */
  herramientas: string[];
  /** Acciones de escritura propuestas (en la prueba no se ejecutan). */
  acciones: string[];
  /** El turno terminó en derivación a una persona. */
  derivo: boolean;
  runId: string | null;
  tokensEntrada: number;
  tokensSalida: number;
  costoCentavos: number;
  error?: string;
}
