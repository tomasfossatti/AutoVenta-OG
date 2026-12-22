import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ leerFicha: vi.fn(), redactarTanda: vi.fn(), redactarOtraVersion: vi.fn() }));
vi.mock("@/lib/autoventa/ficha", () => ({ leerFicha: m.leerFicha }));
vi.mock("./redactar", () => ({ redactarTanda: m.redactarTanda, redactarOtraVersion: m.redactarOtraVersion }));

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Conexion } from "./redactar";
import { FALLA_DE_REDACCION, generarSemana, pedirOtraVersion } from "./semana";

const db = {} as SupabaseClient;
const query = vi.fn();
const cliente = { query: vi.fn(), release: vi.fn() };
const c = { pool: { query, connect: async () => cliente }, cfg: {}, tenantId: "org" } as unknown as Conexion;
const e = {
  semana: "2026-12-28",
  huso: "America/Argentina/Buenos_Aires",
  origen: "manual" as const,
  ahora: new Date("2026-12-27T20:30:00Z"),
};
const textos = { gancho: "g", guion: "guion", copy: "c", grabacion: { plano: "p", lugar: "l", que_mostrar: "q" } };
const ficha = (faltantes: string[] = []) => ({
  ok: true,
  faltantes: { contenido: faltantes },
  ficha: { marca: {}, contenido: { pilares: ["A", "B"], formatos: ["reel", "post"], publicaciones_por_semana: 9 } },
});
/** La base: reclama la semana (o no) y no tiene stock ni semana previa. */
const base = (intento: number | null) =>
  query.mockImplementation(async (sql: string) =>
    sql.includes("insert into public.autoventa_contenido_semanas") ? { rows: intento ? [{ intentos: intento }] : [] } : { rows: [], rowCount: 1 },
  );

beforeEach(() => {
  vi.clearAllMocks();
  m.leerFicha.mockResolvedValue(ficha());
  m.redactarTanda.mockImplementation(async (_c, _f, p) => p.lugares.map((l: { n: number }) => ({ n: l.n, product_id: null, ...textos, gancho: `g${l.n}` })));
  cliente.query.mockResolvedValue({ rowCount: 1, rows: [] });
});

describe("generarSemana", () => {
  it("con la ficha incompleta dice qué falta, sin reclamar ni gastar IA", async () => {
    m.leerFicha.mockResolvedValue(ficha(["marca.tono"]));
    expect(await generarSemana(c, db, e)).toEqual({ ok: false, motivo: "ficha_incompleta", faltantes: ["marca.tono"] });
    expect(query).not.toHaveBeenCalled();
    expect(m.redactarTanda).not.toHaveBeenCalled();
  });

  it("si otra generación la tiene, no gasta IA", async () => {
    base(null);
    expect(await generarSemana(c, db, e)).toEqual({ ok: false, motivo: "ya_generada" });
    expect(m.redactarTanda).not.toHaveBeenCalled();
  });

  it("crea todas las de la ficha, y la segunda oleada ya conoce los ganchos de la primera", async () => {
    base(1);
    expect(await generarSemana(c, db, e)).toEqual({ ok: true, creadas: 9 });
    const inserts = cliente.query.mock.calls.filter(([s]) => String(s).includes("insert into public.autoventa_publicaciones"));
    expect(inserts).toHaveLength(9);
    expect(m.redactarTanda.mock.calls[8]![2].evitar).toContain("g1");
  });

  it("si falta una publicación no guarda la semana a medias y deja la falla escrita", async () => {
    base(1);
    m.redactarTanda.mockResolvedValueOnce(null);
    expect(await generarSemana(c, db, e)).toEqual({ ok: false, motivo: "fallo", frase: FALLA_DE_REDACCION });
    expect(cliente.query).not.toHaveBeenCalled();
    expect(query.mock.calls.at(-1)![1]).toEqual(["org", e.semana, 1, FALLA_DE_REDACCION]);
  });

  it("si perdió la semana mientras escribía, no inserta nada", async () => {
    base(1);
    cliente.query.mockImplementation(async (s: string) => ({ rowCount: s.includes("update") ? 0 : 1, rows: [] }));
    expect(await generarSemana(c, db, e)).toEqual({ ok: false, motivo: "ya_generada" });
    expect(cliente.query.mock.calls.some(([s]) => String(s).includes("insert into"))).toBe(false);
  });
});

describe("pedirOtraVersion", () => {
  const pedido = { id: "pub", comentario: "Más corto", usuarioId: "u", updatedAt: "2026-12-27T20:00:00.123456+00:00" };
  const fila = { formato: "reel", pilar: "A", ...textos, product_id: null, estado: "borrador", versiones: 0, vigente: true };

  it("cambia solo esa fila, y solo si nadie la tocó", async () => {
    query.mockResolvedValueOnce({ rows: [fila] }).mockResolvedValueOnce({ rowCount: 1 });
    m.redactarOtraVersion.mockResolvedValue({ ...textos, guion: "corto" });
    expect(await pedirOtraVersion(c, db, pedido)).toEqual({ ok: true });
    const [sql, params] = query.mock.calls[1]!;
    expect(sql).toMatch(/organization_id = \$1 and id = \$2 and updated_at = \$3/);
    expect(params.slice(0, 5)).toEqual(["org", "pub", pedido.updatedAt, "g", "corto"]);
  });

  it.each([
    [{ vigente: false }, "cambio"],
    [{ estado: "descartada" }, "estado"],
    [{ versiones: 10 }, "tope"],
  ])("no gasta IA si no corresponde: %o", async (cambio, motivo) => {
    query.mockResolvedValueOnce({ rows: [{ ...fila, ...cambio }] });
    expect(await pedirOtraVersion(c, db, pedido)).toEqual({ ok: false, motivo });
    expect(m.redactarOtraVersion).not.toHaveBeenCalled();
  });
});
