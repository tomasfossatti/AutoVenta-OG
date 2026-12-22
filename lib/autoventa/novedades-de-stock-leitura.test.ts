import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { decidirNovedad } from "./novedades-de-stock-leitura";
import { leerEstadoDelStock } from "./stock-por-whatsapp-leitura";

/**
 * Banco de memoria con los filtros que los módulos usan, aplicados de verdad
 * sobre las filas, y con `update` que cambia la fila: el test mide qué unidad
 * cambió y qué decisión quedó, no la forma de la llamada. `bloqueadas` simula
 * la RLS que filtra en silencio (el update no toca la fila).
 */
type Fila = Record<string, unknown>;
function bancoFalso(tablas: Record<string, Fila[]>, bloqueadas: string[] = []) {
  const escritas: { tabla: string; filas: Fila[] }[] = [];
  function consulta(tabla: string) {
    const base = (tablas[tabla] ??= []);
    let filas = [...base];
    let cambios: Fila | null = null;
    const aplicarCambios = () => {
      if (!cambios || bloqueadas.includes(tabla)) return [];
      for (const f of filas) Object.assign(f, cambios);
      escritas.push({ tabla, filas: filas.map((f) => ({ ...f })) });
      return filas;
    };
    const b = {
      select: () => (cambios ? { then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: aplicarCambios(), error: null }).then(ok) } : b),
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
      update: (v: Fila) => ((cambios = v), b),
      upsert: async (f: Fila | Fila[]) => {
        const nuevas = Array.isArray(f) ? f : [f];
        escritas.push({ tabla, filas: nuevas });
        base.push(...nuevas);
        return { error: null };
      },
    };
    return b;
  }
  return { db: { from: consulta } as unknown as SupabaseClient, escritas, tablas };
}

const ORG = "org-a";
const AHORA = new Date("2026-12-22T15:00:00.000Z");
const CARLOS = { group_sender: { name: "Carlos", phone: "+5493511111111", lid: null } };

function msg(id: string, minuto: number, extra: Fila = {}): Fila {
  return {
    id,
    organization_id: ORG,
    conversation_id: "conv-stock",
    type: "text",
    body: null,
    sent_at: new Date(AHORA.getTime() - 3 * 60 * 60 * 1000 + minuto * 60 * 1000).toISOString(),
    direction: "inbound",
    metadata: CARLOS,
    media_storage_path: null,
    reply_to_message_id: null,
    revoked_at: null,
    ...extra,
  };
}
const foto = (id: string, minuto: number, extra: Fila = {}) =>
  msg(id, minuto, { type: "image", media_storage_path: `${ORG}/conv-stock/${id}.jpg`, ...extra });

function tablas(extra: Partial<Record<string, Fila[]>> = {}): Record<string, Fila[]> {
  return {
    autoventa_grupo_de_stock: [{ organization_id: ORG, channel_session_group_id: "g-1" }],
    channel_session_groups: [
      { id: "g-1", organization_id: ORG, subject: "Stock", enabled: true, conversation_id: "conv-stock" },
    ],
    messages: [
      // La Hilux: cargada (sus fotos están marcadas con la unidad).
      foto("h1", 0, { body: "Hilux SRV 2020 U$S 30.000" }),
      foto("h2", 0.1),
      // El Gol: fotos sin texto, y enseguida un "vendida la cronos" que NO es su descripción.
      foto("g1", 60),
      foto("g2", 60.2),
      msg("nombre", 61, { body: "vendida la Cronos" }),
      // Respuesta en cima de la foto de la Hilux.
      msg("resp", 90, { body: "reservada", reply_to_message_id: "h2" }),
      msg("precio", 100, { body: "La Hilux baja a U$S 28.000", reply_to_message_id: "h1" }),
      msg("charla", 110, { body: "buen día, mañana llega el camión" }),
      msg("ya", 120, { body: "vendido el corolla" }),
      msg("otra-conv", 125, { body: "vendida la hilux", conversation_id: "conv-vip" }),
    ],
    autoventa_fotos_de_stock_usadas: [
      { message_id: "h1", organization_id: ORG, destino: "cargada", product_id: "hilux" },
      { message_id: "h2", organization_id: ORG, destino: "cargada", product_id: "hilux" },
    ],
    autoventa_novedades_de_stock: [{ message_id: "ya", organization_id: ORG, destino: "ignorada", product_id: null }],
    catalog_products: [
      { id: "hilux", organization_id: ORG, nome: "Toyota Hilux SRV 2020", marca: "Toyota", preco_cents: 3_000_000, moeda: "USD", ativo: true },
      { id: "cronos", organization_id: ORG, nome: "Fiat Cronos 2022", marca: "Fiat", preco_cents: 2_000_000_000, moeda: "ARS", ativo: true },
      { id: "sin-ficha", organization_id: ORG, nome: "Accesorio", marca: null, preco_cents: 100_00, moeda: "ARS", ativo: true },
      { id: "ajena", organization_id: "org-b", nome: "Gol", marca: "VW", preco_cents: 1, moeda: "ARS", ativo: true },
    ],
    catalog_vehicle_details: [
      { product_id: "hilux", organization_id: ORG, modelo: "Hilux", version: "SRV", anio: 2020, estado: "disponible" },
      { product_id: "cronos", organization_id: ORG, modelo: "Cronos", version: null, anio: 2022, estado: "disponible" },
    ],
    ...extra,
  } as Record<string, Fila[]>;
}

describe("leerEstadoDelStock: las novedades", () => {
  it("lista lo que el grupo dijo de las unidades, con la unidad por respuesta o por nombre, la más nueva primero", async () => {
    const { db } = bancoFalso(tablas());
    const estado = await leerEstadoDelStock(db, ORG, AHORA);
    expect(estado.novedades.map((n) => [n.id, n.estado, n.precio, n.unidadId, n.por])).toEqual([
      ["precio", null, { cents: 2_800_000, moneda: "USD" }, "hilux", "respuesta"],
      ["resp", "reservado", null, "hilux", "respuesta"],
      ["nombre", "vendido", null, "cronos", "nombre"],
    ]);
  });

  it("lo ya decidido, la charla y otra conversación no entran", async () => {
    const { db } = bancoFalso(tablas());
    const ids = (await leerEstadoDelStock(db, ORG, AHORA)).novedades.map((n) => n.id);
    expect(ids).not.toContain("ya");
    expect(ids).not.toContain("charla");
    expect(ids).not.toContain("otra-conv");
  });

  it("el 'vendida' que llega pegado a unas fotos no pasa por la descripción de ese auto", async () => {
    const { db } = bancoFalso(tablas());
    const gol = (await leerEstadoDelStock(db, ORG, AHORA)).lotes.find((l) => l.id === "g1");
    expect(gol?.texto).toBeNull();
  });

  it("las unidades para elegir son las activas con ficha de esta organización", async () => {
    const { db } = bancoFalso(tablas());
    expect((await leerEstadoDelStock(db, ORG, AHORA)).unidades.map((u) => u.id).sort()).toEqual(["cronos", "hilux"]);
  });
});

describe("decidirNovedad", () => {
  const aplicar = (o: Partial<{ mensaje_id: string; producto_id: string; estado: "vendido" | "reservado" | "disponible" | null; precio: { cents: number; moneda: "ARS" | "USD" } | null }> = {}) => ({
    destino: "aplicada" as const,
    mensaje_id: "resp",
    producto_id: "hilux",
    estado: "reservado" as const,
    precio: null,
    ...o,
  });

  it("aplica el estado a la ficha y guarda la decisión con la unidad", async () => {
    const b = bancoFalso(tablas());
    const r = await decidirNovedad(b.db, ORG, "user-1", aplicar());
    expect(r).toEqual({
      ok: true,
      antes: { estado: "disponible", precioCents: 3_000_000, moneda: "USD" },
      despues: { estado: "reservado", precioCents: 3_000_000, moneda: "USD" },
    });
    expect(b.tablas.catalog_vehicle_details!.find((f) => f.product_id === "hilux")?.estado).toBe("reservado");
    expect(b.tablas.autoventa_novedades_de_stock!.at(-1)).toMatchObject({
      message_id: "resp",
      destino: "aplicada",
      product_id: "hilux",
      estado_nuevo: "reservado",
      precio_cents: null,
      decided_by_user_id: "user-1",
    });
  });

  it("aplica el precio y la moneda a la unidad", async () => {
    const b = bancoFalso(tablas());
    const r = await decidirNovedad(b.db, ORG, "user-1", aplicar({ mensaje_id: "precio", estado: null, precio: { cents: 2_800_000, moneda: "USD" } }));
    expect(r.ok).toBe(true);
    expect(b.tablas.catalog_products!.find((f) => f.id === "hilux")).toMatchObject({ preco_cents: 2_800_000, moeda: "USD" });
    expect(b.tablas.catalog_vehicle_details!.find((f) => f.product_id === "hilux")?.estado).toBe("disponible");
  });

  it("ignorar deja la unidad como está y guarda la decisión sin valores", async () => {
    const b = bancoFalso(tablas());
    expect((await decidirNovedad(b.db, ORG, "user-1", { destino: "ignorada", mensaje_id: "charla" })).ok).toBe(true);
    expect(b.escritas.map((e) => e.tabla)).toEqual(["autoventa_novedades_de_stock"]);
    expect(b.tablas.autoventa_novedades_de_stock!.at(-1)).toMatchObject({ destino: "ignorada", product_id: null, estado_nuevo: null });
  });

  it.each([
    ["un texto de otra conversación", aplicar({ mensaje_id: "otra-conv" }), "fuera_del_grupo"],
    ["una foto en vez de un texto", aplicar({ mensaje_id: "h1" }), "fuera_del_grupo"],
    ["una mensaje ya decidida", aplicar({ mensaje_id: "ya" }), "ya_decidida"],
    ["una unidad de otra agencia", aplicar({ producto_id: "ajena" }), "producto_ajeno"],
    ["un estado para una unidad sin ficha", aplicar({ producto_id: "sin-ficha" }), "sin_ficha"],
  ] as const)("%s: no escribe nada", async (_caso, decision, motivo) => {
    const b = bancoFalso(tablas());
    expect(await decidirNovedad(b.db, ORG, "user-1", decision)).toEqual({ ok: false, motivo });
    expect(b.escritas).toEqual([]);
  });

  it("sin grupo elegido no hay nada que decidir", async () => {
    const b = bancoFalso(tablas({ autoventa_grupo_de_stock: [] }));
    expect(await decidirNovedad(b.db, ORG, "user-1", aplicar())).toEqual({ ok: false, motivo: "sin_grupo" });
  });

  it("la RLS no deja tocar la ficha: sin permiso, y la novedad sigue en la lista", async () => {
    const b = bancoFalso(tablas(), ["catalog_vehicle_details"]);
    expect(await decidirNovedad(b.db, ORG, "user-1", aplicar())).toEqual({ ok: false, motivo: "sin_permiso" });
    expect(b.tablas.autoventa_novedades_de_stock!.map((f) => f.message_id)).toEqual(["ya"]);
  });
});
