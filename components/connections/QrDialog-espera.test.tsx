import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CONSULTAS_ATE_DESISTIR_DE_ESPERAR, FALHAS_ATE_AVISAR } from "@/lib/channels/espera-do-pareamento";
import { QrDialog } from "./ConnectionsClient";

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiClient: { get: h.get, post: vi.fn(), patch: vi.fn() } }));
vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (value: string) => value }));

const MSG_SEM_RESPOSTA = /não respondeu em 1 minuto/;
const MSG_INALCANCAVEL = /Não foi possível consultar o serviço de WhatsApp/;

async function passarConsultas(n: number) {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
  }
}

function abrir(onForcePair = vi.fn().mockResolvedValue(undefined)) {
  render(
    <QrDialog
      sessionId="canal-1"
      title="Reconectar"
      wahaConfigured
      onClose={() => {}}
      onConnected={() => {}}
      onForcePair={onForcePair}
    />,
  );
  return onForcePair;
}

beforeEach(() => {
  vi.useFakeTimers();
  h.get.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("STARTING que nunca anda deixa de girar e oferece gerar novo QR", async () => {
  h.get.mockResolvedValue({ data: { status: "STARTING" } });
  const onForcePair = abrir();

  await passarConsultas(CONSULTAS_ATE_DESISTIR_DE_ESPERAR - 2);
  expect(screen.getByText("Preparando o código…")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Gerar novo QR/ })).toBeNull();

  await passarConsultas(2);
  expect(screen.getByText(MSG_SEM_RESPOSTA)).toBeTruthy();
  expect(screen.queryByText("Preparando o código…")).toBeNull();

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /Gerar novo QR/ }));
  });
  expect(onForcePair).toHaveBeenCalledWith("canal-1");
  // Depois do novo pedido, a espera recomeça do zero.
  expect(screen.getByText("Preparando o código…")).toBeTruthy();
});

it("serviço que não responde vira aviso, sem oferecer descartar o vínculo, e some quando volta", async () => {
  h.get.mockRejectedValue(new Error("502"));
  abrir();

  await passarConsultas(FALHAS_ATE_AVISAR);
  expect(screen.getByText(MSG_INALCANCAVEL)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Gerar novo QR/ })).toBeNull();

  h.get.mockResolvedValue({ data: { status: "SCAN_QR_CODE" } });
  await passarConsultas(1);
  expect(screen.queryByText(MSG_INALCANCAVEL)).toBeNull();
  expect(screen.getByAltText("QR Code para conectar WhatsApp")).toBeTruthy();
});
