import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bancoDeDuasEmpresas } from "@/tests/helpers/postgrest-de-duas-empresas";

vi.hoisted(() => {
  process.env.AI_CRED_AES_KEY ||= Buffer.alloc(32, 7).toString("base64");
});
const registro = vi.hoisted(() => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: registro }));

const { cambioDeFinancieraSchema, estadoDeFinanciera, fuenteDeLaAgencia, guardarFinanciera, registrarFalla } = await import("./financiera");
const { ErrorDeFuente } = await import("./cotizador/conexion-decreditos");
const { cotizar } = await import("./cotizador/cotizar");
const { bufToBytea, encryptKey } = await import("@/lib/crypto/aes_gcm");

const CLAVE = "Clave-Inventada-9";
const fila = (organization_id: string, activa = true) => {
  const c = encryptKey(JSON.stringify({ usuario: "usuario-inventado", clave: CLAVE }));
  return {
    organization_id, activa, credenciales_encrypted: bufToBytea(c.ciphertext), credenciales_iv: bufToBytea(c.iv), credenciales_tag: bufToBytea(c.tag),
    updated_at: "2026-12-24T12:00:00Z", ultimo_error: null, ultimo_error_en: null,
  };
};
const montar = (filas: Record<string, unknown>[] = []) => bancoDeDuasEmpresas({ autoventa_financieras: filas, agent_inbox_items: [] });

beforeEach(() => {
  vi.stubEnv("AUTOVENTA_COTIZADOR", "decreditos");
  Object.values(registro).forEach((f) => f.mockClear());
});
afterEach(() => vi.unstubAllEnvs());

describe("la conexión con la financiera es de cada agencia", () => {
  it("una agencia sin credenciales, o con la conexión apagada, no cotiza con las de otra", async () => {
    const banco = montar([fila("org-b"), fila("org-c", false)]);
    expect(await fuenteDeLaAgencia(banco.cliente as never, "org-a")).toBeNull();
    expect(await fuenteDeLaAgencia(banco.cliente as never, "org-c")).toBeNull();
    expect((await fuenteDeLaAgencia(banco.cliente as never, "org-b"))?.nombre).toBe("decreditos");
  });

  it("sin prenderla en la instalación, las credenciales cargadas no se usan", async () => {
    vi.stubEnv("AUTOVENTA_COTIZADOR", "");
    expect(await fuenteDeLaAgencia(montar([fila("org-a")]).cliente as never, "org-a")).toBeNull();
  });

  it("hoy falta el inicio de sesión: no cotiza, queda anotado, avisa y no filtra la clave", async () => {
    const banco = montar([fila("org-a"), fila("org-b")]);
    const fuente = (await fuenteDeLaAgencia(banco.cliente as never, "org-a"))!;
    const r = await cotizar(fuente, { marca: "Fiat", modelo: "Strada", version: "Volcano", anio: 2026, ceroKm: true, montoAFinanciar: 1_000_000 });
    expect(r).toMatchObject({ motivo: "fuente_con_error", error: { codigo: "falta_captura" } });
    await registrarFalla(banco.cliente as never, "org-a", (r as { error: unknown }).error);
    const estado = await estadoDeFinanciera(banco.cliente as never, "org-a");
    expect(estado).toMatchObject({ cargada: true, activa: true, ultimo_error: "falta_captura" });
    expect((await estadoDeFinanciera(banco.cliente as never, "org-b")).ultimo_error).toBeNull();
    expect(banco.linhas("agent_inbox_items")).toMatchObject([{ organization_id: "org-a", status: "open" }]);
    const visible = JSON.stringify([estado, r, banco.linhas("agent_inbox_items"), registro.warn.mock.calls, registro.error.mock.calls]);
    expect(visible).not.toContain(CLAVE);
    expect(visible).not.toContain("usuario-inventado");
    expect(JSON.stringify(banco.linhas("autoventa_financieras"))).not.toContain(CLAVE);
  });

  it("si cambió la llave de cifrado, avisa que hay que cargarlas de nuevo", async () => {
    const rota = { ...fila("org-a"), credenciales_tag: bufToBytea(randomBytes(16)) };
    const banco = montar([rota]);
    expect(await fuenteDeLaAgencia(banco.cliente as never, "org-a")).toBeNull();
    expect(banco.linhas("autoventa_financieras")[0]).toMatchObject({ ultimo_error: "credenciales_ilegibles" });
  });

  it("un error inesperado también queda como código cerrado", async () => {
    const banco = montar([fila("org-a")]);
    await registrarFalla(banco.cliente as never, "org-a", new Error("https://x/?user=prueba@example.com"));
    expect(JSON.stringify([banco.linhas("autoventa_financieras"), registro.warn.mock.calls])).not.toContain("example.com");
    expect(new ErrorDeFuente("sin_respuesta", "x")).toBeInstanceOf(Error);
  });

  it("prender sin haber cargado nada no se puede; usuario y clave van juntos", async () => {
    expect(await guardarFinanciera(montar().cliente as never, "org-a", { activa: true }, "admin")).toBe(false);
    expect(cambioDeFinancieraSchema.safeParse({ activa: true, usuario: "x" }).success).toBe(false);
    expect(cambioDeFinancieraSchema.safeParse({ activa: true, usuario: "x", clave: "y" }).success).toBe(true);
  });
});
