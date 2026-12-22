/**
 * AutoVenta: la lista de la Cola va con la espera más reciente arriba.
 *
 * El inbox pide `?orden=reciente` y la ruta invierte la dirección de
 * `ORDEM_DA_ESPERA` (misma columna, `awaiting_since`). Sin el parámetro el orden
 * sigue siendo el original: el panel de atención corta en 100 y necesita a los
 * que más esperan, y la IA cuenta la posición del cliente con esa misma regla.
 *
 * SABOTAJE medido: sacar el `qs.set("orden", "reciente")` del hook deja rojo el
 * caso del hook; ignorar `q.orden` en el handler deja rojos los dos casos ⭐.
 */
import * as React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/hooks/realtime/useRealtimeChannel", () => ({
  useRealtimeChannel: () => ({ status: "subscribed", ultimaEntrega: { current: null } }),
}));
vi.mock("@/hooks/realtime/useRefetchDeSeguranca", () => ({ useRefetchDeSeguranca: () => ({}) }));
vi.mock("@/lib/api/client", () => ({ apiClient: { get: (url: string) => fakes.get(url) } }));
vi.mock("@/components/feedback/ApiErrorToast", () => ({ showApiError: () => undefined }));

import { listConversationsHandler } from "@/app/api/v1/conversations/_handler";
import { useConversationsRealtime } from "@/hooks/inbox/useConversationsRealtime";
import { ORDEN_DE_LA_COLA } from "@/lib/autoventa/orden-de-la-cola";
import { ORDEM_DA_ESPERA } from "@/lib/inbox/comando-da-conversa";
import { listConversationsQuerySchema } from "@/lib/schemas";

interface Chamada {
  metodo: string;
  args: unknown[];
}

function fakeSupabase() {
  const chamadas: Chamada[] = [];
  const client = {
    from: () => {
      const proxy: Record<string, unknown> = new Proxy(
        {},
        {
          get(_t, prop) {
            if (prop === "then") return (ok: (v: unknown) => unknown) => ok({ data: [], error: null });
            return (...args: unknown[]) => {
              chamadas.push({ metodo: String(prop), args });
              return proxy;
            };
          },
        },
      );
      return proxy;
    },
  };
  return { client: client as never, chamadas };
}

const ctx = {
  organization_id: "org-1",
  requestId: "req-1",
  actor: { type: "user" as const, id: "user-1" },
} as never;

async function ordenes(query: Record<string, unknown>) {
  const { client, chamadas } = fakeSupabase();
  await listConversationsHandler(client, ctx, { limit: 50, ...query } as never);
  return chamadas
    .filter((c) => c.metodo === "order")
    .map((c) => {
      const [col, op] = c.args as [string, { ascending?: boolean; nullsFirst?: boolean } | undefined];
      return `${col} ${op?.ascending ? "asc" : "desc"}${op?.nullsFirst ? " nulls first" : " nulls last"}`;
    });
}

describe("orden de la lista de la Cola", () => {
  it("⭐ con orden=reciente: la espera más reciente arriba, sin mensaje del cliente al final", async () => {
    expect(await ordenes({ comando: ["aguardando"], orden: "reciente" })).toEqual([
      "awaiting_since desc nulls last",
      "id desc nulls last",
    ]);
    expect(ORDEN_DE_LA_COLA.coluna).toBe(ORDEM_DA_ESPERA.coluna);
  });

  it("⭐ el cursor de la segunda página sigue la dirección nueva", async () => {
    const cursor = Buffer.from(JSON.stringify({ sort: "2026-12-20T10:00:00.000Z", id: "c9" })).toString(
      "base64url",
    );
    const { client, chamadas } = fakeSupabase();
    await listConversationsHandler(client, ctx, {
      limit: 50,
      comando: ["aguardando"],
      orden: "reciente",
      cursor,
    } as never);
    const filtro = chamadas.find((c) => c.metodo === "or" && String(c.args[0]).startsWith("awaiting_since"));
    expect(String(filtro?.args[0])).toContain("awaiting_since.lt.");
  });

  it("sin el parámetro, el orden original: el que más espera primero (panel e IA)", async () => {
    expect(await ordenes({ comando: ["aguardando"] })).toEqual([
      "awaiting_since asc nulls last",
      "id asc nulls last",
    ]);
  });

  it("fuera de la Cola el parámetro no cambia nada", async () => {
    expect(await ordenes({ orden: "reciente" })).toEqual([
      "last_message_at desc nulls last",
      "id desc nulls last",
    ]);
  });

  it("la ruta rechaza un valor desconocido", () => {
    expect(listConversationsQuerySchema.safeParse({ orden: "antiguo" }).success).toBe(false);
    expect(listConversationsQuerySchema.safeParse({ orden: "reciente" }).success).toBe(true);
  });
});

describe("el inbox pide el orden nuevo solo en la Cola", () => {
  beforeEach(() => {
    fakes.get.mockReset();
    fakes.get.mockResolvedValue({ data: [] });
  });

  function urlPedida(filtros: Record<string, unknown>) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    renderHook(() => useConversationsRealtime(filtros as never, "org-1"), { wrapper });
    return () => String(fakes.get.mock.calls.find(([u]) => String(u).startsWith("/api/v1/conversations?"))?.[0]);
  }

  it("⭐ la Cola manda orden=reciente", async () => {
    const url = urlPedida({ comando: ["aguardando"] });
    await waitFor(() => expect(url()).toContain("orden=reciente"));
  });

  it("Mías no lo manda", async () => {
    const url = urlPedida({ assigned_to: "me" });
    await waitFor(() => expect(url()).toContain("/api/v1/conversations?"));
    expect(url()).not.toContain("orden=");
  });
});
