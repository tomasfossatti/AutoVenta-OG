import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const guardarSeccion = vi.hoisted(() => vi.fn());
const leerFicha = vi.hoisted(() => vi.fn());
vi.mock("./ficha", async (original) => ({ ...(await original<typeof import("./ficha")>()), guardarSeccion, leerFicha }));
vi.mock("@/lib/auth/cache-curto", () => ({ invalidarOrg: vi.fn() }));

import { agenciaDaFicha } from "./catalogo-web-leitura";
import { COLORES_NEUTROS } from "./colores-del-logo";
import { FICHA_VACIA, type Ficha } from "./ficha";
import { guardarMarca, marcaDeLaAgenciaSchema, seccionesConLaMarca } from "./marca";

const DB = {} as SupabaseClient;
const colores = { fondo: "#FFF", principal: "#0B1F3A", detalle: "#f5b301" };
const entrada = (extra: object = {}) => marcaDeLaAgenciaSchema.parse({ nombre: "Autos del Valle", ...extra });
const ficha: Ficha = {
  ...FICHA_VACIA,
  marca: { tono: "Cercano", color_fondo: "#000000" },
  negocio: { zona_de_venta: ["Neuquén"], financia: true },
  canales: { derivacion_nombre: "Ana" },
};

/** Un admin client que anota lo que le piden. */
function admin(settings: unknown) {
  const llamadas: { rpc: unknown[]; nombre: unknown[] } = { rpc: [], nombre: [] };
  const cliente = {
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { settings }, error: null }) }) }),
      update: (v: unknown) => ({
        eq: () => ({ select: async () => (llamadas.nombre.push(v), { data: [{ id: "o" }], error: null }) }),
      }),
    }),
    rpc: async (_: string, args: { p_marca: unknown }) => (llamadas.rpc.push(args.p_marca), { data: 1, error: null }),
  } as unknown as SupabaseClient;
  return { cliente, llamadas };
}

beforeEach(() => {
  guardarSeccion.mockReset().mockResolvedValue({ ok: true, datos: {} });
  leerFicha.mockReset().mockResolvedValue({ ok: true, ficha, marcaDelSistema: { logoUrl: null, colorPrincipal: null } });
});

describe("marcaDeLaAgenciaSchema", () => {
  it.each(["@autosdelvalle", "autosdelvalle", "https://www.instagram.com/autosdelvalle/?hl=es", "instagram.com/autosdelvalle"])(
    "%s termina en el usuario",
    (escrito) => {
      expect(entrada({ instagram: escrito }).instagram.replace(/^@/, "")).toBe("autosdelvalle");
    },
  );
  it("normaliza los colores y rechaza lo que no es un color", () => {
    expect(entrada({ colores }).colores).toEqual({ fondo: "#ffffff", principal: "#0b1f3a", detalle: "#f5b301" });
    expect(marcaDeLaAgenciaSchema.safeParse({ nombre: "Autos", colores: { ...colores, fondo: "rojo" } }).success).toBe(false);
  });
});

describe("seccionesConLaMarca", () => {
  it("conserva lo que la ficha ya tenía y este formulario no muestra", () => {
    const s = seccionesConLaMarca(ficha, entrada({ colores, direccion: "Ruta 22 km 5" }));
    expect(s.marca).toMatchObject({ tono: "Cercano", color_fondo: "#ffffff", color_acento: "#f5b301" });
    expect(s.negocio).toMatchObject({ zona_de_venta: ["Neuquén"], direccion: "Ruta 22 km 5", financia: false });
    expect(s.canales).toMatchObject({ derivacion_nombre: "Ana" });
  });
  it("sin colores elegidos, los guardados quedan", () => {
    expect(seccionesConLaMarca(ficha, entrada()).marca).toEqual(ficha.marca);
  });
});

describe("guardarMarca", () => {
  it("un dato inválido no deja nada a medio guardar", async () => {
    const { cliente, llamadas } = admin({});
    const r = await guardarMarca(DB, cliente, "o", "u", entrada({ colores, instagram: "autos del valle" }));
    expect(r).toMatchObject({ ok: false, motivo: "invalido", campo: "canales.instagram" });
    expect(guardarSeccion).not.toHaveBeenCalled();
    expect(llamadas).toEqual({ rpc: [], nombre: [] });
  });

  it("al cambiar el color principal lleva el resto de la marca que ya había", async () => {
    const { cliente, llamadas } = admin({
      branding: { app_name: "Mi CRM", accent_hex: "#111111", accent_dark_hex: "#eeeeee", email_from_name: "Ventas", email_reply_to: "a@ejemplo.com" },
    });
    expect(await guardarMarca(DB, cliente, "o", "u", entrada({ colores }))).toEqual({ ok: true });
    expect(llamadas.rpc).toEqual([
      expect.objectContaining({
        app_name: "Mi CRM", accent_hex: "#0b1f3a", accent_dark_hex: "#eeeeee",
        email_from_name: "Ventas", email_reply_to: "a@ejemplo.com",
      }),
    ]);
    expect(llamadas.nombre).toEqual([{ display_name: "Autos del Valle" }]);
    expect(guardarSeccion.mock.calls.map((c) => c[2])).toEqual(["marca", "negocio", "canales"]);
  });

  it("sin colores elegidos no toca el color del sistema", async () => {
    const { cliente, llamadas } = admin({});
    expect(await guardarMarca(DB, cliente, "o", "u", entrada())).toEqual({ ok: true });
    expect(llamadas.rpc).toEqual([]);
  });

  it("sin permiso en la ficha, lo dice y no cambia el nombre", async () => {
    guardarSeccion.mockResolvedValue({ ok: false, motivo: "sin_permiso" });
    const { cliente, llamadas } = admin({});
    expect(await guardarMarca(DB, cliente, "o", "u", entrada())).toMatchObject({ ok: false, motivo: "sin_permiso" });
    expect(llamadas.nombre).toEqual([]);
  });
});

describe("agenciaDaFicha", () => {
  it("la agencia que no cargó nada sale con colores neutros y sin afirmar nada", () => {
    const a = agenciaDaFicha({ ok: true, ficha: FICHA_VACIA, marcaDelSistema: { logoUrl: null, colorPrincipal: null }, faltantes: {} as never, guardada: false });
    expect(a).toMatchObject({ colores: COLORES_NEUTROS, financia: false, tomaUsados: false, garantiaEscrita: false, direccion: null });
  });
  it("una ficha ilegible no derruba la página pública", () => {
    expect(agenciaDaFicha({ ok: false, error: { campo: "", mensaje: "x" } })).toMatchObject({ colores: COLORES_NEUTROS, logoUrl: null });
  });
});
