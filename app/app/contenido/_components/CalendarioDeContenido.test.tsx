/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiClient: api }));
vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (s: string) => s }));

import { CalendarioDeContenido } from "./CalendarioDeContenido";

const publicacion = {
  id: "p1",
  prevista_para: "2026-12-28T22:00:00+00:00",
  formato: "reel",
  pilar: "Tema",
  gancho: "Gancho original",
  guion: "Guion",
  copy: "Texto",
  grabacion: { plano: "p", lugar: "l", que_mostrar: "q" },
  product_id: null,
  unidad: null,
  estado: "borrador",
  updated_at: "2026-12-22T19:00:00.123456+00:00",
  avisos: [],
  origen: "semana",
  tiene_pieza: false,
  imagen: null,
  traba: "apagada",
  envio_error: null,
  envio_detalle: null,
  publicada_url: null,
};
const semana = {
  data: {
    semana: "2026-12-28",
    semanas: { actual: "2026-12-21", proxima: "2026-12-28" },
    huso: "America/Argentina/Buenos_Aires",
    generacion: { estado: "lista", error: null },
    faltantes: [],
    por_revisar: 2,
    publicacion: { publicar: false, borradores: true, cuenta: null, cuentas: [{ id: "ig", nombre: "@agencia" }] },
    publicaciones: [publicacion],
  },
};

let qc: QueryClient;
const pantalla = (puedeAprobar: boolean) =>
  render(
    <QueryClientProvider client={qc}>
      <CalendarioDeContenido puedeEditar puedeAprobar={puedeAprobar} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  api.get.mockReset().mockResolvedValue(semana);
});
afterEach(cleanup);

describe("CalendarioDeContenido", () => {
  it("si falla una relectura de fondo, no se lleva lo que se estaba editando", async () => {
    pantalla(true);
    fireEvent.click(await screen.findByText("Gancho original"));
    fireEvent.click(screen.getByText("Editar"));
    fireEvent.change(screen.getByLabelText("Gancho"), { target: { value: "Lo que estoy escribiendo" } });

    api.get.mockRejectedValue(new Error("sin señal"));
    await act(() => qc.invalidateQueries());
    await waitFor(() => expect(qc.getQueryCache().getAll()[0]!.state.status).toBe("error"));

    expect((screen.getByLabelText("Gancho") as HTMLTextAreaElement).value).toBe("Lo que estoy escribiendo");
  });

  it("avisa cuántos borradores hay en esta semana, aunque abra en la próxima", async () => {
    pantalla(true);
    expect(await screen.findByText("Esta semana (2)")).toBeTruthy();
  });

  it("si nunca cargó, lo dice y deja reintentar", async () => {
    api.get.mockRejectedValueOnce(new Error("sin señal"));
    pantalla(true);
    fireEvent.click(await screen.findByText("Tentar de novo"));
    expect(await screen.findByText("Gancho original")).toBeTruthy();
  });

  it("el gerente edita y pide otra versión, pero no ve Aprobar", async () => {
    pantalla(false);
    fireEvent.click(await screen.findByText("Gancho original"));
    expect(screen.queryByText("Aprovar")).toBeNull();
    expect(screen.getByText("Pedir outra versão")).toBeTruthy();
    expect(screen.getByText("Quem aprova é um administrador.")).toBeTruthy();
  });

  const conUna = (e: object, extra: object = {}) =>
    api.get.mockResolvedValue({ data: { ...semana.data, ...extra, publicaciones: [{ ...publicacion, ...e }] } });

  it("solo el administrador ve la llave, y al prenderla manda la cuenta conectada", async () => {
    api.put.mockResolvedValue({ data: {} });
    pantalla(false);
    await screen.findByText("Gancho original");
    expect(screen.queryByLabelText("Publicar no Instagram o que for aprovado")).toBeNull();
    cleanup();
    pantalla(true);
    fireEvent.click(await screen.findByLabelText("Publicar no Instagram o que for aprovado"));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(expect.stringContaining("/publicacion"), { publicar: true, borradores: true, cuenta: "ig" }),
    );
  });

  it("un borrador de unidad muestra la imagen, no pide grabar, y deja generar la semana", async () => {
    conUna({ formato: "post", origen: "unidad", unidad: "Auto", tiene_pieza: true, imagen: "https://x/a.jpg" }, { generacion: null });
    pantalla(true);
    expect(await screen.findByText("Gerar semana")).toBeTruthy();
    fireEvent.click(screen.getByText("Gancho original"));
    expect(screen.getByRole("img").getAttribute("src")).toBe("https://x/a.jpg");
    expect(screen.queryByText("Copiar roteiro")).toBeNull();
    expect(screen.getByText("Trocar o desenho")).toBeTruthy();
  });

  it.each([
    [{ estado: "aprobada", traba: "sin_archivo" }, "Não tem imagem: esta você publica à mão."],
    [{ estado: "aprobada", traba: null }, "Vai para a fila do Instagram em um ou dois minutos."],
    [{ estado: "borrador", envio_error: "O Instagram não aceitou a publicação." }, /O Instagram não aceitou/],
    [{ estado: "publicada", publicada_url: "https://instagram.com/p/1" }, "Ver no Instagram"],
  ])("dice cómo va el envío: %o", async (e, texto) => {
    conUna(e);
    pantalla(true);
    fireEvent.click(await screen.findByText("Gancho original"));
    expect(screen.getByText(texto)).toBeTruthy();
  });

  it("lo programado se puede cancelar", async () => {
    api.delete.mockResolvedValue({ data: {} });
    conUna({ estado: "programada" });
    pantalla(true);
    fireEvent.click(await screen.findByText("Gancho original"));
    fireEvent.click(screen.getByText("Cancelar o envio"));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith(expect.stringContaining("/p1")));
  });
});
