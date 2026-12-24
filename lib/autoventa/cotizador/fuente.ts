/**
 * De dónde sale una cotización de prendario — fork AutoVenta.
 *
 * La orquestación (`cotizar.ts`) solo conoce esta interfaz. Hoy la cumple la
 * fuente simulada; la conexión real con Decreditos se escribe cuando la
 * financiera autorice el acceso y entregue un usuario por agencia.
 */

export interface Politica {
  /** Porcentaje máximo del valor del auto que se financia. */
  maxLtv: number;
  /** Tope en pesos. */
  maxFin: number;
  maxPlazo: number;
}

export interface Vehiculo {
  anio: number;
  ceroKm: boolean;
}

export interface Modelo {
  /** Código del modelo en la tabla de la financiera. */
  codia: number;
  marca: string;
  descripcion: string;
}

export interface CuotaDePlazo {
  plazo: number;
  /** Una por producto que ofrece la financiera para ese plazo, en pesos. */
  cuotas: number[];
}

export interface FuenteDeCotizacion {
  politica(v: Vehiculo): Promise<Politica>;
  buscarModelos(texto: string, v: Vehiculo): Promise<Modelo[]>;
  /** Valor en pesos que la financiera le asigna al auto. */
  valor(codia: number, v: Vehiculo, politica: Politica): Promise<number>;
  cuotas(codia: number, v: Vehiculo, capital: number, valor: number): Promise<CuotaDePlazo[]>;
}
