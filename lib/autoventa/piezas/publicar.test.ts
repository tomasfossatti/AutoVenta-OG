import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  buscarEnvio: vi.fn(),
  cancelarEnvio: vi.fn(),
  credencialParaPublicar: vi.fn(),
  estadoDelEnvio: vi.fn(),
  programarEnvio: vi.fn(),
  leerUnidad: vi.fn(),
}));
vi.mock("@/lib/channels/social/autoventa-publicaciones", async (original) => ({
  ...(await original<object>()),
  buscarEnvio: m.buscarEnvio,
  cancelarEnvio: m.cancelarEnvio,
  credencialParaPublicar: m.credencialParaPublicar,
  estadoDelEnvio: m.estadoDelEnvio,
  programarEnvio: m.programarEnvio,
}));
vi.mock("./archivo", () => ({ BUCKET_DE_PIEZAS: "autoventa-piezas", leerUnidad: m.leerUnidad }));

import { ErrorDePublicacion } from "@/lib/channels/social/autoventa-publicaciones";

import { FALLA, programarAprobadas, seguirProgramadas } from "./publicar";
import { SQL_POR_PROGRAMAR, SQL_TOMAR_ENVIO } from "./sql";

const query = vi.fn();
const bajar = vi.fn();
const d = {
  pool: { query } as unknown as pg.Pool,
  admin: { storage: { from: () => ({ download: bajar }) } } as unknown as SupabaseClient,
};
const enUnaHora = () => new Date(Date.now() + 3_600_000);
const pieza = { variante: "marco", precio_cents: 100, moneda: "ARS", kilometros: 5 };
const unidad = { disponible: true, precio_cents: 100, moneda: "ARS", kilometros: 5, tipo_de_precio: "total" };
const aprobada = (e = {}) => ({
  id: "pub", organization_id: "org", formato: "post", copy: "Hola", archivos: ["org/pub/a.jpg"], pieza, product_id: "auto",
  prevista_para: enUnaHora(), aprobada_en: "2026-12-23 10:00:00.123456+00", aprobacion: "123", channel_session_id: "ses", intentos: 0, ...e,
});
const programada = (e = {}) => ({
  id: "pub", organization_id: "org", product_id: "auto", pieza, prevista_para: enUnaHora(), externo_id: "p1", channel_session_id: "ses", prendida: true, ...e,
});
let siguePedida: boolean;
const base = (filas: { aprobadas?: unknown[]; programadas?: unknown[]; intento?: number | null }) =>
  query.mockImplementation(async (sql: string) => {
    if (sql === SQL_POR_PROGRAMAR) return { rows: filas.aprobadas ?? [] };
    if (sql === SQL_TOMAR_ENVIO) return { rows: filas.intento === null ? [] : [{ envio_intentos: filas.intento ?? 1 }] };
    if (sql.includes("as prendida")) return { rows: filas.programadas ?? [] };
    if (sql.includes("returning gancho")) return { rows: [{ gancho: "G" }] };
    return { rows: [], rowCount: siguePedida ? 1 : 0 };
  });
const ejecutadas = (trozo: string) => query.mock.calls.filter(([s]) => String(s).includes(trozo));
const falla = () => ejecutadas("returning gancho")[0]?.[1]?.[2];

beforeEach(() => {
  vi.clearAllMocks();
  siguePedida = true;
  m.credencialParaPublicar.mockResolvedValue({ clave: "k", cuenta: "ig" });
  m.leerUnidad.mockResolvedValue(unidad);
  m.programarEnvio.mockResolvedValue("p1");
  m.cancelarEnvio.mockResolvedValue(true);
  bajar.mockResolvedValue({ data: new Blob(["x"]) });
});

describe("programarAprobadas", () => {
  it("manda lo aprobado y lo deja programado con el envío", async () => {
    base({ aprobadas: [aprobada()] });
    await programarAprobadas(d);
    expect(m.programarEnvio).toHaveBeenCalledWith("k", expect.objectContaining({ cuenta: "ig", referencia: "pub:123", historia: false }));
    expect(m.buscarEnvio).not.toHaveBeenCalled();
    expect(ejecutadas("'programada', externo_id")[0]![1]).toEqual(["pub", "org", "p1", "2026-12-23 10:00:00.123456+00"]);
  });

  it("si otra pasada la tomó, no manda nada", async () => {
    base({ aprobadas: [aprobada()], intento: null });
    await programarAprobadas(d);
    expect(m.programarEnvio).not.toHaveBeenCalled();
  });

  it("antes de repetir busca si el intento anterior llegó, y no publica dos veces", async () => {
    base({ aprobadas: [aprobada({ prevista_para: new Date(Date.now() - 60_000) })], intento: 2 });
    m.buscarEnvio.mockResolvedValue("p0");
    await programarAprobadas(d);
    expect(m.programarEnvio).not.toHaveBeenCalled();
    expect(ejecutadas("'programada', externo_id")[0]![1]![2]).toBe("p0");
  });

  it("si la hora pasó mientras se reintentaba, no la publica tarde: avisa", async () => {
    base({ aprobadas: [aprobada({ prevista_para: new Date(Date.now() - 60_000) })], intento: 2 });
    m.buscarEnvio.mockResolvedValue(null);
    await programarAprobadas(d);
    expect(m.programarEnvio).not.toHaveBeenCalled();
    expect(falla()).toBe(FALLA.tiempo);
  });

  it("si cambió el precio después de aprobarla, no sale con el viejo y avisa en la Central", async () => {
    base({ aprobadas: [aprobada()] });
    m.leerUnidad.mockResolvedValue({ ...unidad, precio_cents: 90 });
    await programarAprobadas(d);
    expect(m.programarEnvio).not.toHaveBeenCalled();
    expect(falla()).toBe(FALLA.unidad);
    expect(ejecutadas("agent_inbox_items")).toHaveLength(1);
  });

  it("no lee un archivo de otra publicación", async () => {
    base({ aprobadas: [aprobada({ archivos: ["otra/pub/a.jpg"] })] });
    await programarAprobadas(d);
    expect(bajar).not.toHaveBeenCalled();
    expect(falla()).toBe(FALLA.archivo);
  });

  it("un corte se reintenta sin avisar; un rechazo o el último intento, avisa", async () => {
    base({ aprobadas: [aprobada()] });
    m.programarEnvio.mockRejectedValueOnce(new ErrorDePublicacion("corte", false));
    await programarAprobadas(d);
    expect(falla()).toBeUndefined();
    m.programarEnvio.mockRejectedValueOnce(new ErrorDePublicacion("no", true, 422));
    await programarAprobadas(d);
    expect(falla()).toBe(FALLA.rechazo);
    query.mockClear();
    base({ aprobadas: [aprobada()], intento: 6 });
    m.buscarEnvio.mockResolvedValue(null);
    m.programarEnvio.mockRejectedValueOnce(new ErrorDePublicacion("corte", false));
    await programarAprobadas(d);
    expect(falla()).toBe(FALLA.tiempo);
  });

  it("si la editaron mientras se mandaba, cancela lo que mandó", async () => {
    base({ aprobadas: [aprobada()] });
    siguePedida = false;
    await programarAprobadas(d);
    expect(m.cancelarEnvio).toHaveBeenCalledWith("k", "p1");
  });
});

describe("seguirProgramadas", () => {
  const paso = { prevista_para: new Date(Date.now() - 120_000) };

  it("antes de la hora y sin cambios no molesta al proveedor", async () => {
    base({ programadas: [programada()] });
    await seguirProgramadas(d);
    expect(m.credencialParaPublicar).not.toHaveBeenCalled();
  });

  it("si la unidad se vendió, la frena y avisa", async () => {
    base({ programadas: [programada()] });
    m.leerUnidad.mockResolvedValue({ ...unidad, disponible: false });
    await seguirProgramadas(d);
    expect(m.cancelarEnvio).toHaveBeenCalledWith("k", "p1");
    expect(falla()).toBe(FALLA.unidad);
  });

  it("si apagaron la publicación, la frena sin avisar una falla", async () => {
    base({ programadas: [programada({ prendida: false })] });
    await seguirProgramadas(d);
    expect(m.cancelarEnvio).toHaveBeenCalled();
    expect(ejecutadas("agent_inbox_items")).toHaveLength(0);
    expect(ejecutadas("estado = 'borrador'")).toHaveLength(1);
  });

  it("publicada: guarda el link", async () => {
    base({ programadas: [programada(paso)] });
    m.estadoDelEnvio.mockResolvedValue({ tipo: "publicada", url: "https://i/1" });
    await seguirProgramadas(d);
    expect(ejecutadas("estado = 'publicada'")[0]![1]).toEqual(["pub", "org", "https://i/1"]);
  });

  it("todavía saliendo: espera; un día después, se rinde y avisa", async () => {
    m.estadoDelEnvio.mockResolvedValue({ tipo: "pendiente" });
    base({ programadas: [programada(paso)] });
    await seguirProgramadas(d);
    expect(falla()).toBeUndefined();
    base({ programadas: [programada({ prevista_para: new Date(Date.now() - 25 * 3_600_000) })] });
    await seguirProgramadas(d);
    expect(falla()).toBe(FALLA.tiempo);
  });

  it("falló en Instagram: vuelve a borrador con el motivo", async () => {
    base({ programadas: [programada(paso)] });
    m.estadoDelEnvio.mockResolvedValue({ tipo: "fallo", detalle: "rechazada" });
    await seguirProgramadas(d);
    expect(ejecutadas("returning gancho")[0]![1]).toEqual(["pub", "org", FALLA.rechazo, "rechazada"]);
  });
});
