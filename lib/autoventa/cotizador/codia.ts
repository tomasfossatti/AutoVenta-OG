/**
 * El código del modelo guardado en la unidad — fork AutoVenta.
 *
 * El código vale para los datos con los que se eligió. Si después cambia la
 * marca, el modelo, la versión, el año o la condición, la firma deja de
 * coincidir y el código no se usa: cotizar otro auto es peor que no cotizar.
 *
 * El origen va en la firma porque los códigos de la fuente simulada son
 * inventados y nunca pueden llegar a la financiera.
 */
export type OrigenDelCodia = "manual" | "simulado" | "decreditos";

export interface UnidadParaCodia {
  marca: string | null;
  modelo: string | null;
  version: string | null;
  anio: number | null;
  condicion: string;
}

export interface CodiaGuardado {
  codia: number | null;
  codia_para: string | null;
}

const limpio = (texto: string | null) => (texto ?? "").trim().replace(/\s+/g, " ").toUpperCase();

export function firmaDeCodia(origen: OrigenDelCodia, u: UnidadParaCodia): string {
  return [origen, limpio(u.marca), limpio(u.modelo), limpio(u.version), u.anio ?? "", u.condicion].join("|");
}

/** El código guardado, si sigue valiendo para esta unidad y para esta fuente. */
export function codiaVigente(
  guardado: CodiaGuardado,
  unidad: UnidadParaCodia,
  fuente: Exclude<OrigenDelCodia, "manual">,
): number | null {
  // Un código cargado a mano es de InfoAuto: a la fuente simulada no le sirve.
  const origenes: OrigenDelCodia[] = fuente === "simulado" ? ["simulado"] : ["manual", fuente];
  return origenes.some((o) => firmaDeCodia(o, unidad) === guardado.codia_para) ? guardado.codia : null;
}
