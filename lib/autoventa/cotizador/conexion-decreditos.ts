/**
 * La conexión con la web de agencias de Decreditos — fork AutoVenta.
 *
 * Decreditos no publica una API: los pedidos y las respuestas de acá son los que
 * se observaron el 24/12/2026 en la web de agencias, y pueden cambiar. Por eso
 * cada respuesta pasa por los lectores de `decreditos.ts` y lo que no coincide es
 * un error, nunca un número. Sin reintentos: los decide una persona.
 *
 * FALTAN CAPTURAR el inicio de sesión, `politica-aprobacion` y los autos usados.
 * Hasta tenerlas, `sinCapturar` corta antes de salir a la red
 * (docs/autoventa/decreditos-que-falta.md).
 */
import { leerCuotasTradicionales, leerModelos, leerValor } from "./decreditos";
import type { FuenteDeCotizacion, Politica, Vehiculo } from "./fuente";

export const URL_DE_DECREDITOS = "https://agencias2.decreditos.com";
const TIEMPO_LIMITE_MS = 20_000;

export type CodigoDeError =
  | "sesion_vencida"
  | "sin_respuesta"
  | "formato_distinto"
  | "falta_captura"
  | "error_de_la_financiera"
  | "credenciales_ilegibles";

/** Lleva el paso y el código. Nunca la dirección ni la respuesta: tienen el mail del usuario. */
export class ErrorDeFuente extends Error {
  constructor(
    readonly codigo: CodigoDeError,
    readonly paso: string,
  ) {
    super(`${codigo} en ${paso}`);
    this.name = "ErrorDeFuente";
  }
}

export interface Credenciales {
  usuario: string;
  clave: string;
}

export interface Sesion {
  /** Va igual en `Authorization: Bearer` y en `X-Api-Key`. */
  token: string;
  deviceId: string;
  deviceToken: string;
  userId: string;
  mail: string;
  nombre: string;
}

export interface PasosPorCapturar {
  iniciarSesion(credenciales: Credenciales): Promise<Sesion>;
  politica(vehiculo: Vehiculo): Promise<Politica>;
}

export const sinCapturar: PasosPorCapturar = {
  iniciarSesion: async () => {
    throw new ErrorDeFuente("falta_captura", "inicio de sesión");
  },
  politica: async () => {
    throw new ErrorDeFuente("falta_captura", "politica-aprobacion");
  },
};

export function fuenteDecreditos(
  credenciales: Credenciales,
  opciones: { pasos?: PasosPorCapturar; url?: string; tiempoLimiteMs?: number } = {},
): FuenteDeCotizacion {
  const pasos = opciones.pasos ?? sinCapturar;
  // Un solo límite para toda la cotización: el cliente está esperando.
  const limite = AbortSignal.timeout(opciones.tiempoLimiteMs ?? TIEMPO_LIMITE_MS);
  let sesion: Promise<Sesion> | null = null;
  const abrirSesion = () => (sesion ??= pasos.iniciarSesion(credenciales));

  async function consultar<T>(paso: string, parametros: Record<string, string>, leer: (cuerpo: unknown) => T): Promise<T> {
    const s = await abrirSesion();
    const url = new URL(`/api/simulador/${paso}`, opciones.url ?? URL_DE_DECREDITOS);
    for (const [clave, valor] of Object.entries(parametros)) url.searchParams.set(clave, valor);
    let respuesta: Response;
    let cuerpo: string;
    try {
      respuesta = await fetch(url, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${s.token}`,
          "X-Api-Key": s.token,
          Cookie: `device_id=${s.deviceId}; device_token=${s.deviceToken}`,
        },
        // Una redirección es la pantalla de ingreso: seguirla mandaría la clave a otro lado.
        redirect: "manual",
        cache: "no-store",
        signal: limite,
      });
      if (respuesta.status === 401 || respuesta.status === 403 || (respuesta.status >= 300 && respuesta.status < 400)) {
        throw new ErrorDeFuente("sesion_vencida", paso);
      }
      if (!respuesta.ok) throw new ErrorDeFuente("error_de_la_financiera", paso);
      cuerpo = await respuesta.text();
    } catch (err) {
      throw err instanceof ErrorDeFuente ? err : new ErrorDeFuente("sin_respuesta", paso);
    }
    try {
      return leer(JSON.parse(cuerpo));
    } catch {
      throw new ErrorDeFuente("formato_distinto", paso);
    }
  }

  const soloCeroKm = (v: Vehiculo) => {
    if (!v.ceroKm) throw new ErrorDeFuente("falta_captura", "autos usados");
  };

  return {
    nombre: "decreditos",
    politica: async (v) => {
      soloCeroKm(v);
      await abrirSesion();
      return pasos.politica(v);
    },
    buscarModelos: async (texto, v) => {
      soloCeroKm(v);
      return consultar(
        "select-models",
        { valorInputVehicle: texto, valorInputAnio: String(v.anio), tipoVehiculo: "auto", CEROKM: "true" },
        leerModelos,
      );
    },
    valor: async (codia, v, politica) => {
      soloCeroKm(v);
      return consultar(
        "price-models",
        {
          modelSelect: String(codia),
          valorInputAnio: String(v.anio),
          "politicaAprob[0][MaxLTV]": String(politica.maxLtv),
          "politicaAprob[0][MaxFin]": String(politica.maxFin),
          "politicaAprob[0][MaxPlazo]": String(politica.maxPlazo),
          tipoVehiculo: "auto",
          CEROKM: "true",
        },
        leerValor,
      );
    },
    cuotas: async (modelo, v, capital, valor) => {
      soloCeroKm(v);
      const s = await abrirSesion();
      return consultar(
        "grid-cuotas",
        {
          valorInputAnio: String(v.anio),
          valorInputCapital: capital.toLocaleString("es-AR"),
          valorInputVehicle: `${modelo.marca} - ${modelo.descripcion}`,
          retorno: "0",
          priceMedia: String(valor),
          onlyIncluir: "true",
          onlyUva: "true",
          amountVip: "0",
          tipoVehiculo: "auto",
          userID: s.userId,
          user: s.mail,
          nombreUsuario: s.nombre,
          cilindrada_Moto: "",
          recurso: "Tradicional",
          codInfoAuto: String(modelo.codia),
          CEROKM: "true",
        },
        leerCuotasTradicionales,
      );
    },
  };
}
