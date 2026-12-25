/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiClient: api }));
vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (s: string) => s }));

import { armarPaquete, type UnidadDelStock } from "@/lib/autoventa/marketplace/paquete";

import { ColaDeMarketplace } from "./ColaDeMarketplace";

const unidad: UnidadDelStock = {
  id: "u1", nombre: "Corolla", descripcion: null, marca: "Toyota", precio_cents: 2_500_000_000, moneda: "ARS", fotos: ["a", "b"],
  ficha: {
    condicion: "usado", modelo: "Corolla", version: null, anio: 2021, kilometros: 62000, combustible: "nafta",
    transmision: "manual", color: null, carroceria: null, tipo_de_precio: "total",
  },
};
const item = {
  registro_id: null, product_id: "u1", titulo: "Toyota Corolla 2021", grupo: "publicar", estado: "pendiente", en_stock: "disponible",
  faltan: 0, foto: null, perfil: null, link: null, publicada_en: null, updated_at: null,
};
const vendida = {
  ...item, registro_id: "r2", product_id: null, titulo: "Fiat Cronos 2022", grupo: "baja", estado: "publicada", en_stock: "borrada",
  perfil: "Vendedor Uno", updated_at: "2026-12-24T10:00:00.123456+00:00",
};
let detalle: Record<string, unknown>;

let qc: QueryClient;
const pantalla = (puedeEditarStock = false) =>
  render(
    <QueryClientProvider client={qc}>
      <ColaDeMarketplace puedeEditarStock={puedeEditarStock} />
    </QueryClientProvider>,
  );
const abrir = async () => fireEvent.click(await screen.findByText("Toyota Corolla 2021"));

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  detalle = {
    product_id: "u1", disponible: true, estado: "pendiente", registro_id: null, updated_at: null, perfil: null, link: null, motivo: null,
    publicada_en: null, descripcion_editada: false, portada: { foto: "a", encuadre: "centro", luz: "suave" },
    fotos: [{ camino: "a", url: "/a.jpg" }, { camino: "b", url: "/b.jpg" }],
    paquete: armarPaquete(unidad, { ubicacion: "Calle Ficticia 123", whatsapp: "5492990000000" }),
  };
  api.get.mockReset().mockImplementation(async (ruta: string) =>
    ruta.endsWith("/marketplace") ? { data: { unidades: [vendida, item] } } : { data: detalle },
  );
  api.patch.mockReset().mockResolvedValue({ data: {} });
  api.post.mockReset().mockResolvedValue({ data: {} });
});
afterEach(cleanup);

describe("Marketplace", () => {
  it("lo que hay que dar de baja va arriba y se da de baja con confirmación, aunque la unidad ya no exista", async () => {
    pantalla();
    const baja = await screen.findByTestId("marketplace-baja");
    expect(baja.compareDocumentPosition(screen.getByTestId("marketplace-publicar")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(baja).getByText("Apagada do estoque")).toBeTruthy();
    fireEvent.click(within(baja).getByText("Já a removi do Facebook"));
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByText("Sim, já a removi"));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/v1/autoventa/marketplace/bajas", { id: "r2", updated_at: vendida.updated_at }),
    );
  });

  it("completa solo el dato que falta", async () => {
    pantalla();
    await abrir();
    fireEvent.change(await screen.findByTestId("marketplace-completar-carroceria"), { target: { value: "sedan" } });
    expect(screen.queryByTestId("marketplace-completar-combustible")).toBeNull();
    fireEvent.click(screen.getByText("Salvar dados"));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/api/v1/autoventa/marketplace/u1", { accion: "completar", carroceria: "sedan" }));
  });

  it("cambiar la portada no se lleva el texto que se está escribiendo", async () => {
    pantalla();
    await abrir();
    fireEvent.click(await screen.findByText("Editar texto"));
    fireEvent.change(screen.getByLabelText(/WhatsApp são colocados/), { target: { value: "Lo que estoy escribiendo" } });
    detalle = { ...detalle, updated_at: "2026-12-24T11:00:00+00:00", portada: { foto: "b", encuadre: "centro", luz: "suave" } };
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Foto 2"));
    });
    await waitFor(() => expect(screen.getByLabelText("Foto 2").getAttribute("aria-pressed")).toBe("true"));
    expect((screen.getByLabelText(/WhatsApp são colocados/) as HTMLTextAreaElement).value).toBe("Lo que estoy escribiendo");
  });

  it("registra con el perfil, y el estado por defecto es en revisión", async () => {
    pantalla();
    await abrir();
    const form = await screen.findByTestId("marketplace-registrar");
    fireEvent.change(within(form).getByLabelText("Perfil do Facebook"), { target: { value: "Vendedor Uno" } });
    fireEvent.submit(form);
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("/api/v1/autoventa/marketplace/u1", {
        accion: "registrar", updated_at: null, estado: "en_revision", perfil: "Vendedor Uno", link: "", motivo: "",
      }),
    );
  });

  it("si falta un obligatorio no deja descargar ni registrar, y al vendedor lo manda con un gerente", async () => {
    detalle = { ...detalle, paquete: armarPaquete({ ...unidad, precio_cents: 0 }, { ubicacion: "Calle", whatsapp: null }) };
    pantalla();
    await abrir();
    const faltan = await screen.findByTestId("marketplace-faltantes");
    expect(within(faltan).getByRole("alert").textContent).toContain("Preço");
    expect(within(faltan).getAllByText(/Peça a um gerente/)).toHaveLength(2);
    expect((screen.getByText("Baixar fotos e texto") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Registrar publicação" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
