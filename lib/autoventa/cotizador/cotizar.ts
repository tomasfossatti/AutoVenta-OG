/**
 * La cotización de un prendario sobre una unidad del stock — fork AutoVenta.
 *
 * No dice si la persona califica: eso crea una operación en la cuenta de la
 * agencia y lo hace un vendedor. Acá solo salen cuotas de referencia.
 *
 * Nunca se completa un dato que falta ni se reintenta: ante cualquier duda la
 * respuesta es "que lo cotice un vendedor".
 */
import { elegirModelo } from "./elegir-modelo";
import type { CuotaDePlazo, FuenteDeCotizacion, Modelo } from "./fuente";

export interface Pedido {
  marca: string;
  modelo: string;
  version: string;
  anio: number;
  ceroKm: boolean;
  /** Pesos. */
  montoAFinanciar: number;
  plazo?: number;
  /** El código ya guardado en la unidad; con él no se busca por nombre. */
  codia?: number | null;
}

export type Motivo = "modelo_no_identificado" | "plazo_no_disponible" | "sin_cuotas" | "fuente_con_error";

export type Resultado =
  | { tipo: "cotizada"; mensaje: string; codia: number; unidad: string; maximo: number; cuotas: CuotaDePlazo[] }
  | { tipo: "monto_excede"; codia: number; unidad: string; maximo: number }
  | { tipo: "no_cotizada"; motivo: Exclude<Motivo, "fuente_con_error"> }
  | { tipo: "no_cotizada"; motivo: "fuente_con_error"; error: unknown };

/** El control previo al envío la exige (`cuotas-cotizadas.ts`). */
export const SUJETAS_A_APROBACION = "Son valores de referencia, sujetos a la aprobación del crédito.";

export const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-AR")}`;

function renglon(p: CuotaDePlazo): string {
  const min = Math.min(...p.cuotas);
  const max = Math.max(...p.cuotas);
  return `• ${p.plazo} meses: ${min === max ? pesos(min) : `de ${pesos(min)} a ${pesos(max)}`}`;
}

export async function cotizar(fuente: FuenteDeCotizacion, pedido: Pedido): Promise<Resultado> {
  const vehiculo = { anio: pedido.anio, ceroKm: pedido.ceroKm };
  try {
    const politica = await fuente.politica(vehiculo);
    const modelo: Modelo | null = pedido.codia
      ? { codia: pedido.codia, marca: pedido.marca, descripcion: `${pedido.modelo} ${pedido.version}` }
      : elegirModelo(
          await fuente.buscarModelos(`${pedido.marca} - ${pedido.modelo} ${pedido.version}`, vehiculo),
          pedido,
        );
    if (!modelo) return { tipo: "no_cotizada", motivo: "modelo_no_identificado" };

    const valor = await fuente.valor(modelo.codia, vehiculo, politica);
    const maximo = Math.min(Math.floor((valor * politica.maxLtv) / 100), politica.maxFin);
    // El auto se nombra como está en el stock, que es como lo conoce el cliente.
    const unidad = `${pedido.marca} ${pedido.modelo} ${pedido.version} ${pedido.ceroKm ? "0 km" : pedido.anio}`;
    if (pedido.montoAFinanciar > maximo) return { tipo: "monto_excede", codia: modelo.codia, unidad, maximo };
    if (pedido.plazo !== undefined && pedido.plazo > politica.maxPlazo) {
      return { tipo: "no_cotizada", motivo: "plazo_no_disponible" };
    }

    const todas = await fuente.cuotas(modelo, vehiculo, pedido.montoAFinanciar, valor);
    const elegidas = todas.filter(
      (p) => p.plazo <= politica.maxPlazo && (pedido.plazo === undefined || p.plazo === pedido.plazo),
    );
    if (elegidas.length === 0) {
      return { tipo: "no_cotizada", motivo: pedido.plazo === undefined ? "sin_cuotas" : "plazo_no_disponible" };
    }

    const mensaje = [
      `${unidad}, financiando ${pesos(pedido.montoAFinanciar)}:`,
      ...elegidas.map(renglon),
      SUJETAS_A_APROBACION,
    ].join("\n");
    return { tipo: "cotizada", mensaje, codia: modelo.codia, unidad, maximo, cuotas: elegidas };
  } catch (error) {
    return { tipo: "no_cotizada", motivo: "fuente_con_error", error };
  }
}
