/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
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
};
const semana = {
  data: {
    semana: "2026-12-28",
    semanas: { actual: "2026-12-21", proxima: "2026-12-28" },
    huso: "America/Argentina/Buenos_Aires",
    generacion: { estado: "lista", error: null },
    faltantes: [],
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
});
