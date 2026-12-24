/**
 * De dónde sale una cotización de prendario — fork AutoVenta.
 *
 * La orquestación (`cotizar.ts`) solo conoce esta interfaz.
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
  /** Queda guardada en cada cotización: una de prueba nunca se confunde con una real. */
  nombre: "simulado" | "decreditos";
  politica(v: Vehiculo): Promise<Politica>;
  buscarModelos(texto: string, v: Vehiculo): Promise<Modelo[]>;
  /** Valor en pesos que la financiera le asigna al auto. */
  valor(codia: number, v: Vehiculo, politica: Politica): Promise<number>;
  cuotas(modelo: Modelo, v: Vehiculo, capital: number, valor: number): Promise<CuotaDePlazo[]>;
}
