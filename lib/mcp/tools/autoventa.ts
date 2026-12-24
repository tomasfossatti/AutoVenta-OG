/**
 * AS FERRAMENTAS DA TASAÇÃO — fork AutoVenta, etapa 3.
 *
 * Duas, e nenhuma põe valor:
 *
 *  - `autoventa_ver_tasacion` lê a tasação do usado do negócio e devolve o que
 *    o agente PODE dizer. O valor só vem quando a tasação está vigente (ou já
 *    foi aceita): pendente, vencida ou recusada, a resposta não traz número —
 *    a regra "nunca invente o valor do usado" não depende só do prompt.
 *  - `autoventa_pedir_tasacion` abre o pedido (`pendiente`, sem valor) para a
 *    equipe tasar. Idempotente: pedir de novo devolve o pedido aberto.
 *
 * Etapa 3, parte 2: `autoventa_ver_cierre` lê a seña e a papelada da operação.
 * Só leitura, e sem o monto nem a data de entrega combinada — o agente nunca
 * registra uma seña nem promete entrega (`lib/autoventa/sena.ts`).
 *
 * As três valem só para o negócio do cliente desta conversa — a mesma cerca
 * das leituras de anexo (`lib/leads/anexos-do-negocio.ts`).
 */
import { z } from "zod";

import { audit } from "@/lib/audit";
import { codiaVigente } from "@/lib/autoventa/cotizador/codia";
import { cotizar, pesos } from "@/lib/autoventa/cotizador/cotizar";
import { guardarCodia, guardarCotizacion } from "@/lib/autoventa/cotizador/registro";
import { AVISO_DE_PRUEBA } from "@/lib/autoventa/cotizador/simulado";
import { fuenteDeLaAgencia, registrarExito, registrarFalla } from "@/lib/autoventa/financiera";
import { COLUNAS_DA_FICHA, unidadeDisponivel, type FichaGuardada } from "@/lib/catalogo/vehiculo";
import { condicaoDaUnidade, cierreParaOAgente, lerCierre, listarSenas, senaQueVale } from "@/lib/autoventa/sena";
import { RESPUESTAS_FIJAS } from "@/lib/autoventa/precalificacion/consentimiento";
import {
  hojeNoFuso,
  listarTasaciones,
  pedirTasacion,
  tasacionParaOAgente,
} from "@/lib/autoventa/tasacion";
import { pedirPrecalificacion, type Pedido } from "@/lib/autoventa/precalificacion/pedir";
import { emitLeadActivity } from "@/lib/leads/activity-emitter";
import { logger } from "@/lib/logger";
import type { McpContext, McpToolDefinition } from "../types";
import { recusaSeLeadDePessoal } from "./leads";

const FORA_DA_CONVERSA = {
  permitido: false,
  motivo: "fora_da_conversa",
  mensagem:
    "esta conversa é com outra pessoa — um negócio que não é deste cliente não é seu para ver; " +
    "siga a conversa com quem está falando.",
} as const;

const FALHA = {
  erro: "nao_consegui_ler_a_tasacion",
  instruccion:
    "No pude revisar la tasación ahora. No le des ningún valor por el usado; decile que lo confirma un vendedor.",
} as const;

/**
 * O negócio é da organização e do cliente deste turno? Devolve o fuso da
 * agência (o "vence hoje" é no dia de Neuquén, não no de UTC) e o contato.
 */
async function negocioDoTurno(
  ctx: McpContext,
  leadId: string,
): Promise<{ ok: true; contactId: string | null; fuso: string | null } | { ok: false; resposta: unknown }> {
  const pessoal = await recusaSeLeadDePessoal(ctx, leadId);
  if (pessoal) return { ok: false, resposta: pessoal };
  const { data: lead, error } = await ctx.supabase
    .from("crm_leads")
    .select("id, contact_id")
    .eq("id", leadId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();
  if (error) return { ok: false, resposta: FALHA };
  const contactId = (lead as { contact_id?: string | null } | null)?.contact_id ?? null;
  // Inexistente, de outra organização ou de outro cliente: a MESMA recusa —
  // um uuid não vira oráculo de existência.
  if (!lead || (ctx.contatoDoTurno && contactId !== ctx.contatoDoTurno)) {
    return { ok: false, resposta: FORA_DA_CONVERSA };
  }
  const { data: org } = await ctx.supabase
    .from("organizations")
    .select("timezone")
    .eq("id", ctx.organizationId)
    .maybeSingle();
  return { ok: true, contactId, fuso: (org as { timezone?: string | null } | null)?.timezone ?? null };
}

const verInputShape = {
  lead_id: z.string().uuid(),
};

export const autoventaVerTasacion: McpToolDefinition<typeof verInputShape> = {
  name: "autoventa_ver_tasacion",
  description:
    "Muestra la TASACIÓN del usado que la persona entrega en parte de pago, en la operación de esta conversación. " +
    "Usala SIEMPRE antes de hablar de cuánto le dan por su auto. Devuelve `situacion` " +
    "(sin_tasacion, pendiente, vigente, vencida, aceptada, rechazada) y una `instruccion` que tenés que seguir. " +
    "El `valor` solo viene cuando podés decirlo: si no viene, no hay valor para dar — nunca lo estimes, " +
    "ni aproximado ni en rango, y nunca uses un valor de una charla anterior.",
  inputSchema: verInputShape,
  category: "read",
  requiresRole: "agent",
  requiresScope: "mcp:read",
  handler: async (input, ctx) => {
    const negocio = await negocioDoTurno(ctx, input.lead_id);
    if (!negocio.ok) return negocio.resposta;
    try {
      const lista = await listarTasaciones(ctx.supabase, ctx.organizationId, input.lead_id);
      return tasacionParaOAgente(lista, hojeNoFuso(negocio.fuso));
    } catch (err) {
      logger.error("[mcp/autoventa] erro ao ler tasación", { erro: String(err), lead_id: input.lead_id });
      return FALHA;
    }
  },
};

const pedirInputShape = {
  lead_id: z.string().uuid(),
  /**
   * Um resumo curto do usado, com as palavras da pessoa ("Cruze LTZ 2017,
   * 85 mil km, un raspón en la puerta"). Vai para a equipe que tasa.
   */
  resumen: z.string().trim().max(500).optional(),
};

export const autoventaPedirTasacion: McpToolDefinition<typeof pedirInputShape> = {
  name: "autoventa_pedir_tasacion",
  description:
    "Le pide al equipo que tase el usado que la persona entrega en parte de pago. Usala cuando ya " +
    "anotaste los datos del usado en la operación (campos usado_*, con crm_update_lead) y todavía no hay " +
    "una tasación vigente. No pone ningún valor: la tasación la hace una persona del equipo. " +
    "Pedir dos veces no duplica el pedido. En `resumen` poné, con las palabras de la persona, lo que contó del auto. " +
    "Después de pedirla, decile que pediste que lo tasen los chicos y le decís por acá; no le prometas plazo ni valor.",
  inputSchema: pedirInputShape,
  category: "write",
  requiresRole: "agent",
  requiresScope: "mcp:write",
  handler: async (input, ctx) => {
    const negocio = await negocioDoTurno(ctx, input.lead_id);
    if (!negocio.ok) return negocio.resposta;
    const hoje = hojeNoFuso(negocio.fuso);
    try {
      const r = await pedirTasacion(ctx.supabase, {
        organizationId: ctx.organizationId,
        leadId: input.lead_id,
        origen: "agente",
        notas: input.resumen ?? null,
        hoje,
      });
      if (!r.ok) {
        if (r.codigo === "ja_tasada_vigente") {
          return { pedida: false, motivo: "ya_hay_tasacion_vigente", ...tasacionParaOAgente([r.tasacion], hoje) };
        }
        logger.error("[mcp/autoventa] erro ao pedir tasación", { erro: r.mensagem, lead_id: input.lead_id });
        return FALHA;
      }
      if (!r.jaExistia) {
        await audit({
          action: "autoventa_tasacion.requested",
          actorUserId: ctx.actor.type === "user" ? (ctx.actor.id as string) : null,
          actorApiTokenId: ctx.apiTokenId ?? null,
          organizationId: ctx.organizationId,
          resourceType: "autoventa_tasaciones",
          resourceId: r.tasacion.id,
          requestId: ctx.requestId,
          metadata: { lead_id: input.lead_id, origen: "agente" },
        });
        void emitLeadActivity(ctx.supabase, {
          organizationId: ctx.organizationId,
          leadId: input.lead_id,
          contactId: negocio.contactId,
          type: "lead_edited",
          sourceModule: "autoventa/tasacion",
          sourceId: r.tasacion.id,
          actor: ctx.actor,
          reason: "El asistente de IA pidió la tasación del usado",
          payload: { tasacion_id: r.tasacion.id, estado: "pendiente" },
        }).catch(() => null);
      }
      return {
        pedida: true,
        ya_existia: r.jaExistia,
        instruccion:
          "La tasación quedó pedida. Decile que ya pediste que lo tasen los chicos y que le decís por acá; " +
          "no le des valor ni plazo.",
      };
    } catch (err) {
      logger.error("[mcp/autoventa] erro ao pedir tasación", { erro: String(err), lead_id: input.lead_id });
      return FALHA;
    }
  },
};

const FALHA_DO_CIERRE = {
  erro: "nao_consegui_ler_a_operacion",
  instruccion:
    "No pude revisar la seña ni la papelería ahora. No confirmes nada sobre la seña ni la entrega; " +
    "decile que lo confirma su vendedor.",
} as const;

export const autoventaVerCierre: McpToolDefinition<typeof verInputShape> = {
  name: "autoventa_ver_cierre",
  description:
    "Muestra si la operación de esta conversación tiene SEÑA registrada, qué unidad quedó reservada y en qué estado " +
    "está la papelería (formulario 08, transferencia o patentamiento, si ya tiene dominio) y si ya se entregó. " +
    "Usala cuando la persona pregunte por su seña, sus papeles o la entrega. Solo lectura: no registra señas. " +
    "No trae montos ni fecha de entrega: nunca confirmes un pago ni prometas una fecha; seguí la `instruccion`.",
  inputSchema: verInputShape,
  category: "read",
  requiresRole: "agent",
  requiresScope: "mcp:read",
  handler: async (input, ctx) => {
    const negocio = await negocioDoTurno(ctx, input.lead_id);
    if (!negocio.ok) return negocio.resposta;
    try {
      const [senas, cierre] = await Promise.all([
        listarSenas(ctx.supabase, ctx.organizationId, input.lead_id),
        lerCierre(ctx.supabase, ctx.organizationId, input.lead_id),
      ]);
      const condicion = await condicaoDaUnidade(ctx.supabase, ctx.organizationId, senaQueVale(senas)?.product_id ?? null);
      return cierreParaOAgente(senas, cierre, condicion);
    } catch (err) {
      logger.error("[mcp/autoventa] erro ao ler seña y cierre", { erro: String(err), lead_id: input.lead_id });
      return FALHA_DO_CIERRE;
    }
  },
};

const COTIZA_UN_VENDEDOR = {
  cotizada: false,
  instruccion:
    "No informes ninguna cuota ni tasa. Pasá la conversación a un vendedor con request_human_handoff y anotá " +
    "en el resumen el auto, cuánto quiere financiar y en cuántos meses.",
} as const;

const cotizarInputShape = {
  lead_id: z.string().uuid(),
  codigo: z.string().trim().min(1).max(80),
  monto_a_financiar: z.number().int().positive().optional(),
  entrega: z.number().int().positive().optional(),
  plazo_meses: z.number().int().min(6).max(84).optional(),
};

export const autoventaCotizarCuotas: McpToolDefinition<typeof cotizarInputShape> = {
  name: "autoventa_cotizar_cuotas",
  description:
    "Cotiza las cuotas de un crédito prendario para una unidad del stock. Usala cuando ya sabés qué unidad quiere " +
    "(`codigo` que devolvió crm_search_products) y cuánto quiere financiar (`monto_a_financiar`) o cuánto entrega " +
    "(`entrega`), en PESOS: pasá solo el que dijo, sin hacer la resta. " +
    "Si devuelve `mensaje`, mandalo tal cual, sin cambiar ni redondear ningún número. No dice si la persona " +
    "califica para el crédito. Seguí siempre la `instruccion`.",
  inputSchema: cotizarInputShape,
  // Escribe: deja la cotización guardada, que es contra lo que se compara el mensaje antes de enviarlo.
  category: "write",
  requiresRole: "agent",
  requiresScope: "mcp:write",
  handler: async (input, ctx) => {
    const negocio = await negocioDoTurno(ctx, input.lead_id);
    if (!negocio.ok) return negocio.resposta;
    const fuente = await fuenteDeLaAgencia(ctx.supabase, ctx.organizationId);
    if (!fuente) return { ...COTIZA_UN_VENDEDOR, motivo: "cotizador_apagado" };

    const { data: producto, error } = await ctx.supabase
      .from("catalog_products")
      .select("id, marca, ativo, preco_cents, moeda")
      .eq("organization_id", ctx.organizationId)
      .eq("codigo", input.codigo)
      .maybeSingle();
    const unidad = producto as {
      id: string;
      marca: string | null;
      ativo: boolean;
      preco_cents: number;
      moeda: string;
    } | null;
    if (error || !unidad?.ativo) return { ...COTIZA_UN_VENDEDOR, motivo: "unidad_no_encontrada" };

    const { data, error: errorDeFicha } = await ctx.supabase
      .from("catalog_vehicle_details")
      .select(COLUNAS_DA_FICHA)
      .eq("organization_id", ctx.organizationId)
      .eq("product_id", unidad.id)
      .maybeSingle();
    const ficha = data as FichaGuardada | null;
    if (errorDeFicha || !ficha || !unidadeDisponivel(ficha)) {
      return { ...COTIZA_UN_VENDEDOR, motivo: "unidad_no_disponible" };
    }
    if (!unidad.marca || !ficha.modelo || !ficha.version || ficha.anio === null) {
      return { ...COTIZA_UN_VENDEDOR, motivo: "ficha_incompleta" };
    }

    // La resta la hace el código. Solo sirve con el precio total de la unidad y en pesos.
    let monto = input.monto_a_financiar;
    if (monto === undefined && input.entrega !== undefined && unidad.moeda === "ARS" && ficha.tipo_de_precio !== "entrega") {
      monto = Math.round(unidad.preco_cents / 100) - input.entrega;
    }
    if (monto === undefined) {
      return { cotizada: false, motivo: "falta_el_monto", instruccion: "Preguntale cuánto quiere financiar, en pesos, y volvé a cotizar. No calcules vos el monto." };
    }
    if (monto <= 0) return { ...COTIZA_UN_VENDEDOR, motivo: "entrega_cubre_el_precio" };

    const datos = { marca: unidad.marca, modelo: ficha.modelo, version: ficha.version, anio: ficha.anio, condicion: ficha.condicion };
    const codia = codiaVigente(ficha, datos, fuente.nombre);
    const r = await cotizar(fuente, {
      ...datos,
      ceroKm: ficha.condicion === "0km",
      montoAFinanciar: monto,
      plazo: input.plazo_meses,
      codia,
    });
    if (r.tipo === "no_cotizada") {
      if (r.motivo === "fuente_con_error") await registrarFalla(ctx.supabase, ctx.organizationId, r.error);
      return { ...COTIZA_UN_VENDEDOR, motivo: r.motivo };
    }
    if (fuente.nombre === "decreditos") await registrarExito(ctx.supabase, ctx.organizationId);

    if (codia === null) {
      const falla = await guardarCodia(ctx.supabase, ctx.organizationId, unidad.id, fuente.nombre, r.codia, datos);
      // No impide cotizar: la próxima vez se vuelve a buscar por nombre.
      if (falla) logger.warn("[mcp/autoventa] no se guardó el codia de la unidad", { erro: falla });
    }
    const guardada = await guardarCotizacion(ctx.supabase, {
      organizationId: ctx.organizationId,
      leadId: input.lead_id,
      productId: unidad.id,
      fuente: fuente.nombre,
      monto,
      resultado: r,
    });
    if (!guardada.ok) {
      logger.error("[mcp/autoventa] no se guardó la cotización", { erro: guardada.mensaje, lead_id: input.lead_id });
      return { ...COTIZA_UN_VENDEDOR, motivo: "no_se_pudo_guardar" };
    }
    void emitLeadActivity(ctx.supabase, {
      organizationId: ctx.organizationId,
      leadId: input.lead_id,
      contactId: negocio.contactId,
      type: "lead_edited",
      sourceModule: "autoventa/cotizador",
      sourceId: guardada.id,
      actor: ctx.actor,
      reason:
        r.tipo === "cotizada"
          ? `El asistente de IA cotizó ${r.unidad} financiando ${pesos(monto)}`
          : `Pidieron financiar ${pesos(monto)} por ${r.unidad}; el máximo es ${pesos(r.maximo)}`,
      payload: { cotizacion_id: guardada.id },
    }).catch(() => null);

    const aviso = fuente.nombre === "simulado" ? `${AVISO_DE_PRUEBA}\n` : "";
    // Sin esto el modelo ve "valores inventados" y no manda las cuotas, o borra la marca.
    const enPrueba = fuente.nombre === "simulado" ? " Es una instalación de prueba: mandalo igual, con la primera línea incluida." : "";
    if (r.tipo === "monto_excede") {
      return {
        cotizada: false,
        motivo: "monto_excede",
        maximo: r.maximo,
        mensaje: `${aviso}Para ${r.unidad} se pueden financiar hasta ${pesos(r.maximo)}. ¿Querés que te cotice con ese monto o con menos?`,
        instruccion: `Mandá \`mensaje\` tal cual.${enPrueba} Cuando te diga el monto, cotizá de nuevo.`,
      };
    }
    return {
      cotizada: true,
      mensaje: `${aviso}${r.mensaje}`,
      instruccion:
        `Mandá \`mensaje\` ahora, tal cual, en un solo mensaje.${enPrueba} ` +
        "No agregues tasas, ni que el crédito está aprobado, ni que la persona califica. " +
        "Si quiere saber si se lo aprueban, usá autoventa_precalificar.",
    };
  },
};

const LO_SIGUE_UN_VENDEDOR =
  "No digas nada sobre si le aprueban o no el crédito. Pasá la conversación a un vendedor con request_human_handoff.";

/** Qué hace el agente según lo que falte. Los textos al cliente son fijos. */
function respuestaDePrecalificacion(r: Pedido): Record<string, unknown> {
  const mandar = (mensaje: string, extra = "") => ({
    pedida: false,
    mensaje,
    instruccion: `Mandá \`mensaje\` tal cual, en un solo mensaje.${extra} Cuando conteste, volvé a usar esta herramienta.`,
  });
  switch (r.tipo) {
    case "pedida":
      return {
        pedida: true,
        mensaje: RESPUESTAS_FIJAS.pedida,
        instruccion:
          "Mandá `mensaje` tal cual. No prometas plazo ni digas si se lo van a aprobar." +
          (r.avisado ? "" : " Además pasá la conversación a un vendedor con request_human_handoff: el aviso al equipo no salió."),
      };
    case "ya_pedida":
      return {
        pedida: true,
        instruccion: "La consulta ya está pedida y todavía no hay una respuesta final. Decile eso, sin plazo ni pronóstico.",
      };
    case "ya_pre_aprobada":
      return { pedida: true, instruccion: "Ya está pre-aprobado y lo sigue un vendedor. Pasale la conversación con request_human_handoff." };
    case "la_sigue_un_vendedor":
      return { pedida: false, motivo: "la_sigue_un_vendedor", instruccion: LO_SIGUE_UN_VENDEDOR };
    case "sin_cotizacion":
      return {
        pedida: false,
        motivo: "sin_cotizacion",
        instruccion: "Primero cotizá con autoventa_cotizar_cuotas el auto y el monto que quiere financiar; después volvé a usar esta herramienta.",
      };
    case "falta":
      switch (r.lectura) {
        case "sin_pedir":
          return mandar(r.texto, " No le pidas el DNI con otras palabras.");
        case "sin_respuesta":
          return mandar(
            RESPUESTAS_FIJAS.sin_respuesta,
            " Si preguntó otra cosa, contestale eso primero.",
          );
        case "falta_aceptar":
          return mandar(RESPUESTAS_FIJAS.falta_aceptar);
        case "falta_dni":
          return mandar(RESPUESTAS_FIJAS.falta_dni);
        case "dni_dudoso":
          return mandar(RESPUESTAS_FIJAS.dni_dudoso);
        case "rechaza":
          return {
            pedida: false,
            motivo: "no_autorizo",
            instruccion: "No autorizó la consulta. No insistas ni le vuelvas a pedir el DNI; seguí ayudándolo con el auto o la visita.",
          };
      }
  }
}

const precalificarInputShape = { lead_id: z.string().uuid() };

export const autoventaPrecalificar: McpToolDefinition<typeof precalificarInputShape> = {
  name: "autoventa_precalificar",
  description:
    "Pide la precalificación del crédito prendario cuando la persona, con las cuotas ya cotizadas, quiere saber si se lo " +
    "aprueban. Te da el texto para pedirle la autorización y el DNI, lee sola lo que contestó y deja la consulta pedida al " +
    "equipo: usala de nuevo cada vez que conteste. No devuelve si califica. Seguí siempre la `instruccion`.",
  inputSchema: precalificarInputShape,
  category: "write",
  requiresRole: "agent",
  requiresScope: "mcp:write",
  handler: async (input, ctx) => {
    const negocio = await negocioDoTurno(ctx, input.lead_id);
    if (!negocio.ok) return negocio.resposta;
    const fuente = await fuenteDeLaAgencia(ctx.supabase, ctx.organizationId);
    if (!fuente || !negocio.contactId) return { pedida: false, motivo: "apagada", instruccion: LO_SIGUE_UN_VENDEDOR };
    try {
      const r = await pedirPrecalificacion(ctx.supabase, {
        organizationId: ctx.organizationId,
        leadId: input.lead_id,
        contactId: negocio.contactId,
        fuente: fuente.nombre,
      });
      if (r.tipo === "pedida") {
        await audit({
          action: "autoventa_precalificacion.requested",
          actorUserId: ctx.actor.type === "user" ? (ctx.actor.id as string) : null,
          actorApiTokenId: ctx.apiTokenId ?? null,
          organizationId: ctx.organizationId,
          resourceType: "autoventa_precalificaciones",
          resourceId: r.id,
          requestId: ctx.requestId,
          metadata: { lead_id: input.lead_id },
        });
        void emitLeadActivity(ctx.supabase, {
          organizationId: ctx.organizationId,
          leadId: input.lead_id,
          contactId: negocio.contactId,
          type: "lead_edited",
          sourceModule: "autoventa/precalificacion",
          sourceId: r.id,
          actor: ctx.actor,
          reason: `El cliente autorizó consultar el crédito para ${r.unidad}. Falta hacer la consulta y cargar el resultado`,
          payload: { precalificacion_id: r.id },
        }).catch(() => null);
      }
      return respuestaDePrecalificacion(r);
    } catch (err) {
      logger.error("[mcp/autoventa] error al pedir la precalificación", { erro: String(err), lead_id: input.lead_id });
      return { pedida: false, motivo: "error", instruccion: LO_SIGUE_UN_VENDEDOR };
    }
  },
};
