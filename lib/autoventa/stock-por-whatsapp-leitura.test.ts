import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const descarga = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ download: descarga }) } }),
}));

import { elegirGrupoDelStock, fotoDelGrupo, leerEstadoDelStock, marcarLote } from "./stock-por-whatsapp-leitura";

/**
 * Banco de memoria con los filtros que el módulo usa (eq, in, is, gte, order,
 * limit), aplicados de verdad sobre las filas: el test mide qué se consulta y
 * qué se escribe, no la forma de la llamada.
 */
type Fila = Record<string, unknown>;
function bancoFalso(tablas: Record<string, Fila[]>) {
  const escritas: { tabla: string; filas: Fila[]; opciones: unknown }[] = [];
  function consulta(tabla: string) {
    let filas = [...(tablas[tabla] ?? [])];
    const b = {
      select: () => b,
      eq: (c: string, v: unknown) => ((filas = filas.filter((f) => f[c] === v)), b),
      in: (c: string, vs: unknown[]) => ((filas = filas.filter((f) => vs.includes(f[c]))), b),
      is: (c: string, v: unknown) => ((filas = filas.filter((f) => (f[c] ?? null) === v)), b),
      gte: (c: string, v: string) => ((filas = filas.filter((f) => String(f[c]) >= v)), b),
      order: (c: string, o: { ascending: boolean }) => (
        (filas = filas.sort((x, y) => (String(x[c]) < String(y[c]) ? -1 : 1) * (o.ascending ? 1 : -1))), b
      ),
      limit: (n: number) => ((filas = filas.slice(0, n)), b),
      maybeSingle: async () => ({ data: filas[0] ?? null, error: null }),
      then: (ok: (r: { data: Fila[]; error: null }) => unknown) => Promise.resolve({ data: filas, error: null }).then(ok),
      upsert: async (f: Fila | Fila[], opciones: unknown) => {
        escritas.push({ tabla, filas: Array.isArray(f) ? f : [f], opciones });
        return { error: null };
      },
    };
    return b;
  }
  return { db: { from: consulta } as unknown as SupabaseClient, escritas };
}

const ORG = "org-a";
const AHORA = new Date("2026-12-19T15:00:00.000Z");
const GRUPO = { id: "g-1", organization_id: ORG, subject: "Stock Autos del Valle", enabled: true, conversation_id: "conv-stock" };
const OTRO_GRUPO = { id: "g-2", organization_id: ORG, subject: "Clientes VIP", enabled: true, conversation_id: "conv-vip" };
const DE_OTRA_ORG = { id: "g-9", organization_id: "org-b", subject: "Ajeno", enabled: true, conversation_id: "conv-b" };

function foto(id: string, minuto: number, extra: Fila = {}): Fila {
  return {
    id,
    organization_id: ORG,
    conversation_id: "conv-stock",
    type: "image",
    body: null,
    sent_at: new Date(AHORA.getTime() - 60 * 60 * 1000 + minuto * 60 * 1000).toISOString(),
    direction: "inbound",
    metadata: { group_sender: { name: "Carlos", phone: "+5493511111111", lid: null } },
    media_storage_path: `${ORG}/conv-stock/${id}.jpg`,
    media_mime: "image/jpeg",
    revoked_at: null,
    ...extra,
  };
}

function tablas(extra: Partial<Record<string, Fila[]>> = {}): Record<string, Fila[]> {
  return {
    autoventa_grupo_de_stock: [{ organization_id: ORG, channel_session_group_id: "g-1" }],
    channel_session_groups: [GRUPO, OTRO_GRUPO, DE_OTRA_ORG],
    messages: [
      foto("f1", 0, { body: "Hilux 2020 U$S 30.000" }),
      foto("f2", 0.1),
      foto("f3", 20, { body: "Gol Trend 2015" }),
      foto("f4", 20.1),
      foto("vip", 21, { conversation_id: "conv-vip" }),
      foto("vieja", -60 * 24 * 40),
      foto("borrada", 30, { revoked_at: "2026-12-19T14:40:00Z" }),
    ],
    autoventa_fotos_de_stock_usadas: [],
    catalog_products: [{ id: "u-1", organization_id: ORG }, { id: "u-9", organization_id: "org-b" }],
    ...extra,
  } as Record<string, Fila[]>;
}

beforeEach(() => descarga.mockReset());

describe("leerEstadoDelStock", () => {
  it("lista los grupos ligados de la organización y los lotes del grupo elegido, el más nuevo primero", async () => {
    const { db } = bancoFalso(tablas());
    const estado = await leerEstadoDelStock(db, ORG, AHORA);
    expect(estado.grupo).toEqual({ id: "g-1", nombre: "Stock Autos del Valle", activo: true });
    expect(estado.grupos.map((g) => g.id).sort()).toEqual(["g-1", "g-2"]);
    expect(estado.lotes.map((l) => l.fotos)).toEqual([["f3", "f4"], ["f1", "f2"]]);
    expect(estado.lotes[1]?.texto).toBe("Hilux 2020 U$S 30.000");
  });

  it("no mezcla fotos de otra conversación, ni viejas, ni borradas para todos", async () => {
    const { db } = bancoFalso(tablas());
    const fotos = (await leerEstadoDelStock(db, ORG, AHORA)).lotes.flatMap((l) => l.fotos);
    expect(fotos).not.toContain("vip");
    expect(fotos).not.toContain("vieja");
    expect(fotos).not.toContain("borrada");
  });

  it("esconde el lote con alguna foto ya cargada o descartada", async () => {
    const { db } = bancoFalso(
      tablas({ autoventa_fotos_de_stock_usadas: [{ message_id: "f2", organization_id: ORG, destino: "descartada" }] }),
    );
    expect((await leerEstadoDelStock(db, ORG, AHORA)).lotes.map((l) => l.id)).toEqual(["f3"]);
  });

  it("sin grupo elegido: los grupos para elegir y ningún lote", async () => {
    const { db } = bancoFalso(tablas({ autoventa_grupo_de_stock: [] }));
    const estado = await leerEstadoDelStock(db, ORG, AHORA);
    expect(estado.grupo).toBeNull();
    expect(estado.lotes).toEqual([]);
    expect(estado.grupos).toHaveLength(2);
  });

  it("el grupo desvinculado en Conexiones sigue elegido, marcado como inactivo", async () => {
    const { db } = bancoFalso(tablas({ channel_session_groups: [{ ...GRUPO, enabled: false }] }));
    const estado = await leerEstadoDelStock(db, ORG, AHORA);
    expect(estado.grupo?.activo).toBe(false);
    expect(estado.grupos).toEqual([]);
  });
});

describe("elegirGrupoDelStock", () => {
  it("guarda un grupo ligado de la organización", async () => {
    const { db, escritas } = bancoFalso(tablas({ autoventa_grupo_de_stock: [] }));
    expect(await elegirGrupoDelStock(db, ORG, "user-1", "g-2")).toEqual({ ok: true });
    expect(escritas).toEqual([
      expect.objectContaining({
        tabla: "autoventa_grupo_de_stock",
        filas: [{ organization_id: ORG, channel_session_group_id: "g-2", updated_by_user_id: "user-1" }],
      }),
    ]);
  });

  it("rechaza el grupo de otra organización o uno desvinculado, sin escribir", async () => {
    const { db, escritas } = bancoFalso(tablas({ channel_session_groups: [GRUPO, DE_OTRA_ORG, { ...OTRO_GRUPO, enabled: false }] }));
    expect(await elegirGrupoDelStock(db, ORG, "user-1", "g-9")).toEqual({ ok: false, motivo: "grupo_ajeno" });
    expect(await elegirGrupoDelStock(db, ORG, "user-1", "g-2")).toEqual({ ok: false, motivo: "grupo_ajeno" });
    expect(escritas).toEqual([]);
  });

  it("'ninguno' guarda nulo", async () => {
    const { db, escritas } = bancoFalso(tablas());
    expect(await elegirGrupoDelStock(db, ORG, null, null)).toEqual({ ok: true });
    expect(escritas[0]?.filas[0]).toMatchObject({ channel_session_group_id: null });
  });
});

describe("marcarLote", () => {
  it("marca todas las fotos del lote como cargadas con la unidad, sin pisar una marca anterior", async () => {
    const { db, escritas } = bancoFalso(tablas());
    expect(await marcarLote(db, ORG, "user-1", { destino: "cargada", mensajes: ["f1", "f2", "f1"], producto_id: "u-1" })).toEqual({
      ok: true,
    });
    expect(escritas).toHaveLength(1);
    expect(escritas[0]?.filas.map((f) => [f.message_id, f.destino, f.product_id])).toEqual([
      ["f1", "cargada", "u-1"],
      ["f2", "cargada", "u-1"],
    ]);
    expect(escritas[0]?.opciones).toEqual({ onConflict: "message_id", ignoreDuplicates: true });
  });

  it("descartada no lleva unidad", async () => {
    const { db, escritas } = bancoFalso(tablas());
    await marcarLote(db, ORG, "user-1", { destino: "descartada", mensajes: ["f3"] });
    expect(escritas[0]?.filas[0]).toMatchObject({ message_id: "f3", destino: "descartada", product_id: null });
  });

  it("una foto de otra conversación no se marca, y nada del lote se escribe", async () => {
    const { db, escritas } = bancoFalso(tablas());
    expect(await marcarLote(db, ORG, "user-1", { destino: "descartada", mensajes: ["f1", "vip"] })).toEqual({
      ok: false,
      motivo: "fuera_del_grupo",
    });
    expect(escritas).toEqual([]);
  });

  it("la unidad de otra organización no se acepta", async () => {
    const { db, escritas } = bancoFalso(tablas());
    expect(await marcarLote(db, ORG, "user-1", { destino: "cargada", mensajes: ["f1"], producto_id: "u-9" })).toEqual({
      ok: false,
      motivo: "producto_ajeno",
    });
    expect(escritas).toEqual([]);
  });

  it("sin grupo elegido no se marca nada", async () => {
    const { db, escritas } = bancoFalso(tablas({ autoventa_grupo_de_stock: [] }));
    expect(await marcarLote(db, ORG, "user-1", { destino: "descartada", mensajes: ["f1"] })).toEqual({ ok: false, motivo: "sin_grupo" });
    expect(escritas).toEqual([]);
  });
});

describe("fotoDelGrupo", () => {
  it("devuelve los bytes de una foto guardada del grupo", async () => {
    descarga.mockResolvedValue({ data: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" }), error: null });
    const { db } = bancoFalso(tablas());
    const r = await fotoDelGrupo(db, ORG, "f1");
    expect(r).toMatchObject({ ok: true, mime: "image/jpeg" });
    expect(descarga).toHaveBeenCalledWith(`${ORG}/conv-stock/f1.jpg`);
  });

  it("una foto de otra conversación no se baja", async () => {
    const { db } = bancoFalso(tablas());
    expect(await fotoDelGrupo(db, ORG, "vip")).toEqual({ ok: false, motivo: "no_encontrada" });
    expect(descarga).not.toHaveBeenCalled();
  });

  it("la que el WhatsApp todavía no entregó responde sin_guardar", async () => {
    const { db } = bancoFalso(tablas({ messages: [foto("f1", 0, { media_storage_path: null })] }));
    expect(await fotoDelGrupo(db, ORG, "f1")).toEqual({ ok: false, motivo: "sin_guardar" });
  });

  it("un camino del Storage fuera de la organización no se baja", async () => {
    const { db } = bancoFalso(tablas({ messages: [foto("f1", 0, { media_storage_path: "org-b/x/f1.jpg" })] }));
    expect(await fotoDelGrupo(db, ORG, "f1")).toEqual({ ok: false, motivo: "no_encontrada" });
    expect(descarga).not.toHaveBeenCalled();
  });
});
