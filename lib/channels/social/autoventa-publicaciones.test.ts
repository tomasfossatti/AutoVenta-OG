import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buscarEnvio, cancelarEnvio, estadoDelEnvio, programarEnvio } from "./autoventa-publicaciones";

const llamar = vi.fn();
const responde = (estado: number, cuerpo: unknown) =>
  llamar.mockResolvedValueOnce(new Response(cuerpo === null ? null : JSON.stringify(cuerpo), { status: estado }));

beforeEach(() => {
  vi.stubGlobal("fetch", llamar);
  vi.stubEnv("ZERNIO_API_BASE_URL", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  llamar.mockReset();
});

const envio = { cuenta: "ig1", referencia: "pub:123", imagen: Buffer.from("x"), copy: "Hola", historia: false, cuando: "2026-12-24T15:00:00.000Z" };
const cuerpoDe = (i: number) => JSON.parse(llamar.mock.calls[i]![1].body as string);

describe("programarEnvio", () => {
  it("sube la imagen y programa el post por la v2, con una clave que impide repetirlo", async () => {
    responde(200, { url: "https://cdn.test/a.jpg" });
    responde(201, { id: "p1", platforms: [] });
    expect(await programarEnvio("k", envio)).toBe("p1");
    // El host importa: la v2 no existe en el que usa la v1.
    expect(llamar.mock.calls.map((c) => c[0])).toEqual([
      "https://api.zernio.com/v2/media/uploads",
      "https://api.zernio.com/v2/posts",
    ]);
    expect(llamar.mock.calls[1]![1].headers["Idempotency-Key"]).toBe("pub:123");
    expect(cuerpoDe(1)).toEqual({
      content: "Hola",
      mediaItems: [{ type: "image", url: "https://cdn.test/a.jpg" }],
      platforms: [{ platform: "instagram", accountId: "ig1" }],
      scheduledFor: envio.cuando,
      externalId: "pub:123",
    });
  });

  it("la historia va marcada como historia y sin texto", async () => {
    responde(200, { url: "https://cdn.test/a.jpg" });
    responde(201, { id: "p1" });
    await programarEnvio("k", { ...envio, historia: true });
    expect(cuerpoDe(1).platforms[0].platformOptions).toEqual({ contentType: "story" });
    expect(cuerpoDe(1)).not.toHaveProperty("content");
  });

  it.each([
    [422, { error: { message: "muy ancha", retryable: false } }, true],
    [409, { error: { message: "en curso", retryable: true } }, false],
    [500, null, false],
    [401, {}, true],
  ])("HTTP %i: distingue lo que vale la pena reintentar", async (estado, cuerpo, definitivo) => {
    responde(estado, cuerpo);
    await expect(programarEnvio("k", envio)).rejects.toMatchObject({ definitivo, estado });
  });

  it("un corte de red se reintenta", async () => {
    llamar.mockRejectedValueOnce(new Error("ECONNRESET"));
    await expect(programarEnvio("k", envio)).rejects.toMatchObject({ definitivo: false });
  });
});

describe("seguir, buscar y cancelar", () => {
  it.each([
    [{ status: "published", platformPostUrl: "https://instagram.com/p/1" }, { tipo: "publicada", url: "https://instagram.com/p/1" }],
    [{ status: "published", platformPostUrl: "javascript:alert(1)" }, { tipo: "publicada", url: null }],
    [{ status: "failed", error: { message: "rechazada" } }, { tipo: "fallo", detalle: "rechazada" }],
    [{ status: "processing" }, { tipo: "pendiente" }],
    [{ status: "pending", hold: { reason: "account_inactive" } }, { tipo: "fallo", detalle: expect.stringContaining("desconectada") }],
  ])("lee %o", async (destino, esperado) => {
    responde(200, { id: "p1", platforms: [destino] });
    expect(await estadoDelEnvio("k", "p1")).toEqual(esperado);
  });

  it("lo que ya no existe en el proveedor no quedó publicado", async () => {
    responde(404, {});
    expect(await estadoDelEnvio("k", "p1")).toMatchObject({ tipo: "fallo" });
  });

  it("busca por la referencia nuestra", async () => {
    responde(200, { data: [{ id: "p9" }] });
    expect(await buscarEnvio("k", "pub:123")).toBe("p9");
    expect(new URL(llamar.mock.calls[0]![0]).searchParams.get("externalId")).toBe("pub:123");
    responde(200, { data: [] });
    expect(await buscarEnvio("k", "pub:123")).toBeNull();
  });

  it("cancelar: listo, ya no estaba, o ya salió", async () => {
    responde(200, {});
    expect(await cancelarEnvio("k", "p1")).toBe(true);
    responde(404, {});
    expect(await cancelarEnvio("k", "p1")).toBe(true);
    responde(400, { error: { message: "published" } });
    expect(await cancelarEnvio("k", "p1")).toBe(false);
  });
});
