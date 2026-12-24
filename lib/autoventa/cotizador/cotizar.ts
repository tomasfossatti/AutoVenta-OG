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
import type { CuotaDePlazo, FuenteDeCotizacion } from "./fuente";

export interface Pedido {
  marca: string;
  modelo: string;
  version: string;
  anio: number;
  ceroKm: boolean;
  /** Pesos. */
  montoAFinanciar: number;
  plazo?: number;
}

export type Motivo = "modelo_no_identificado" | "plazo_no_disponible" | "sin_cuotas" | "fuente_con_error";

export type Resultado =
  | { tipo: "cotizada"; mensaje: string; codia: number }
  | { tipo: "monto_excede"; maximo: number }
  | { tipo: "no_cotizada"; motivo: Motivo };

const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-AR")}`;

function renglon(p: CuotaDePlazo): string {
  const min = Math.min(...p.cuotas);
  const max = Math.max(...p.cuotas);
  return `• ${p.plazo} meses: ${min === max ? pesos(min) : `de ${pesos(min)} a ${pesos(max)}`}`;
}

export async function cotizar(fuente: FuenteDeCotizacion, pedido: Pedido): Promise<Resultado> {
  const vehiculo = { anio: pedido.anio, ceroKm: pedido.ceroKm };
  try {
    const politica = await fuente.politica(vehiculo);
    const modelos = await fuente.buscarModelos(`${pedido.marca} - ${pedido.modelo} ${pedido.version}`, vehiculo);
    const modelo = elegirModelo(modelos, pedido);
    if (!modelo) return { tipo: "no_cotizada", motivo: "modelo_no_identificado" };

    const valor = await fuente.valor(modelo.codia, vehiculo, politica);
    const maximo = Math.min(Math.floor((valor * politica.maxLtv) / 100), politica.maxFin);
    if (pedido.montoAFinanciar > maximo) return { tipo: "monto_excede", maximo };
    if (pedido.plazo !== undefined && pedido.plazo > politica.maxPlazo) {
      return { tipo: "no_cotizada", motivo: "plazo_no_disponible" };
    }

    const todas = await fuente.cuotas(modelo.codia, vehiculo, pedido.montoAFinanciar, valor);
    const elegidas = todas.filter(
      (p) => p.plazo <= politica.maxPlazo && (pedido.plazo === undefined || p.plazo === pedido.plazo),
    );
    if (elegidas.length === 0) {
      return { tipo: "no_cotizada", motivo: pedido.plazo === undefined ? "sin_cuotas" : "plazo_no_disponible" };
    }

    const auto = `${modelo.marca} ${modelo.descripcion} ${pedido.ceroKm ? "0 km" : pedido.anio}`;
    const mensaje = [
      `${auto}, financiando ${pesos(pedido.montoAFinanciar)}:`,
      ...elegidas.map(renglon),
      "Son valores de referencia, sujetos a la aprobación del crédito.",
    ].join("\n");
    return { tipo: "cotizada", mensaje, codia: modelo.codia };
  } catch {
    return { tipo: "no_cotizada", motivo: "fuente_con_error" };
  }
}
