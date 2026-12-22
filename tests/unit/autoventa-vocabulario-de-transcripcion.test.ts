/**
 * Fork AutoVenta — el vocabulario del stock llega al Whisper como `prompt`.
 *
 * El defecto medido (20/12/2026, VPS de una agencia, Groq `whisper-large-v3`):
 * "Toyota Hilux" volvió transcrito como "Toyota E-Boost". El arreglo manda las
 * marcas y los nombres de las unidades activas en el campo `prompt`, que
 * Whisper documenta para sesgar la grafía de palabras poco comunes.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import type * as ModuloDeEnv from "@/lib/env";
import {
  TETO_DEL_VOCABULARIO,
  leerVocabularioDeTranscripcion,
  vocabularioDelCatalogo,
} from "@/lib/autoventa/vocabulario-de-transcripcion";
import { apiTranscriptionProvider, campoDeVocabulario } from "@/lib/messaging/media/transcription";

const transcricaoDoEnv = vi.hoisted(() => ({
  apiKey: "gsk-test",
  baseUrl: "https://api.groq.com/openai/v1",
  model: "whisper-large-v3",
  languages: "es",
}));
vi.mock("@/lib/env", async (importOriginal) => {
  const real = await importOriginal<typeof ModuloDeEnv>();
  return {
    env: {
      ...real.env,
      get TRANSCRIPTION_API_KEY() {
        return transcricaoDoEnv.apiKey;
      },
      get TRANSCRIPTION_BASE_URL() {
        return transcricaoDoEnv.baseUrl;
      },
      get TRANSCRIPTION_MODEL() {
        return transcricaoDoEnv.model;
      },
      get TRANSCRIPTION_LANGUAGES() {
        return transcricaoDoEnv.languages;
      },
    },
  };
});

function respostaOk() {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ text: "hola, sigue la hilux?" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("vocabularioDelCatalogo", () => {
  it("junta marca y nombre, saca el año y no repite", () => {
    const texto = vocabularioDelCatalogo([
      { nome: "Toyota Hilux SRV 2021", marca: "Toyota" },
      { nome: "Amarok V6 Comfortline 2019", marca: "Volkswagen" },
      { nome: "Amarok V6 Comfortline 2022", marca: "Volkswagen" },
      { nome: "  Tracker   Premier LTZ ", marca: "Chevrolet" },
      { nome: "Kicks Advance", marca: null },
    ]);
    expect(texto).toBe(
      "Consultas por autos: Toyota Hilux SRV, Volkswagen Amarok V6 Comfortline, Chevrolet Tracker Premier LTZ, Kicks Advance.",
    );
  });

  it("catálogo vacío o sin nombres da cadena vacía", () => {
    expect(vocabularioDelCatalogo([])).toBe("");
    expect(vocabularioDelCatalogo([{ nome: " ", marca: null }, { nome: "2020", marca: "" }])).toBe("");
  });

  it("nunca pasa del tope y corta entre una unidad y otra", () => {
    const muchas = Array.from({ length: 120 }, (_, i) => ({ nome: `Modelo Largo Numero ${i}`, marca: "Marca" }));
    const texto = vocabularioDelCatalogo(muchas);
    expect(texto.length).toBeLessThanOrEqual(TETO_DEL_VOCABULARIO);
    expect(texto.endsWith(".")).toBe(true);
    expect(texto).not.toMatch(/, \.$/);
    expect(texto).toMatch(/Marca Modelo Largo Numero \d+\.$/);
  });
});

describe("leerVocabularioDeTranscripcion", () => {
  it("filtra por la organización y solo lee unidades activas", async () => {
    const filtros: Array<[string, unknown]> = [];
    const consulta = {
      select: () => consulta,
      eq: (col: string, val: unknown) => {
        filtros.push([col, val]);
        return consulta;
      },
      order: () => consulta,
      limit: async () => ({ data: [{ nome: "Hilux SRV", marca: "Toyota" }], error: null }),
    };
    const supabase = { from: (tabla: string) => (expect(tabla).toBe("catalog_products"), consulta) };
    const texto = await leerVocabularioDeTranscripcion(supabase as never, "org-1");
    expect(filtros).toEqual([
      ["organization_id", "org-1"],
      ["ativo", true],
    ]);
    expect(texto).toBe("Consultas por autos: Toyota Hilux SRV.");
  });

  it("propaga el error de lectura para que el worker siga sin vocabulario", async () => {
    const consulta = {
      select: () => consulta,
      eq: () => consulta,
      order: () => consulta,
      limit: async () => ({ data: null, error: { message: "boom" } }),
    };
    await expect(leerVocabularioDeTranscripcion({ from: () => consulta } as never, "org-1")).rejects.toThrow(
      "boom",
    );
  });
});

describe("la lectura del stock tiene tope", () => {
  it("una consulta que nunca responde se corta y no cuelga la transcripción", async () => {
    const consulta = {
      select: () => consulta,
      eq: () => consulta,
      order: () => consulta,
      limit: () => new Promise(() => {}),
    };
    await expect(leerVocabularioDeTranscripcion({ from: () => consulta } as never, "org-1", 20)).rejects.toThrow(
      /pasó de 20 ms/,
    );
  });
});

describe("el vocabulario en el pedido de transcripción", () => {
  it("solo los modelos Whisper reciben el campo prompt", () => {
    expect(campoDeVocabulario("whisper-large-v3", "Toyota Hilux")).toEqual([["prompt", "Toyota Hilux"]]);
    expect(campoDeVocabulario("whisper-1", "Toyota Hilux")).toEqual([["prompt", "Toyota Hilux"]]);
    expect(campoDeVocabulario("openai/whisper-large-v3", "Toyota Hilux")).toEqual([["prompt", "Toyota Hilux"]]);
    expect(campoDeVocabulario("gpt-transcribe", "Toyota Hilux")).toEqual([]);
    expect(campoDeVocabulario("whisper-large-v3", "  ")).toEqual([]);
    expect(campoDeVocabulario("whisper-large-v3", undefined)).toEqual([]);
  });

  it("apiTranscriptionProvider manda el prompt en el multipart", async () => {
    const fetchMock = respostaOk();
    await apiTranscriptionProvider(
      { apiKey: "gsk-test", model: "whisper-large-v3", vocabulario: "Consultas por autos: Toyota Hilux." },
      fetchMock,
    ).transcribe(Buffer.from([1]), "audio/ogg");
    const corpo = fetchMock.mock.calls[0]![1].body as FormData;
    expect(corpo.get("prompt")).toBe("Consultas por autos: Toyota Hilux.");
  });

  it("sin vocabulario el pedido queda igual que antes", async () => {
    const fetchMock = respostaOk();
    await apiTranscriptionProvider({ apiKey: "gsk-test", model: "whisper-large-v3" }, fetchMock).transcribe(
      Buffer.from([1]),
      "audio/ogg",
    );
    const corpo = fetchMock.mock.calls[0]![1].body as FormData;
    expect(corpo.has("prompt")).toBe(false);
  });

  it("el servicio de la instalación (Groq) recibe el vocabulario por la escalera", async () => {
    const fetchMock = respostaOk();
    vi.stubGlobal("fetch", fetchMock);
    const { decidirTranscricao } = await import("@/lib/messaging/media/escada-de-transcricao");
    const decisao = await decidirTranscricao({ vocabulario: "Consultas por autos: Toyota Hilux." });
    expect(decisao.origem).toBe("servico_da_instalacao");
    await decisao.transcriber!.transcribe(Buffer.from([1]), "audio/ogg");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
    const corpo = init.body as FormData;
    expect(corpo.get("prompt")).toBe("Consultas por autos: Toyota Hilux.");
    expect(corpo.get("language")).toBe("es");
  });
});
