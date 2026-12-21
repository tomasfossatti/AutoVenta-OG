import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import {
  FICHA_VACIA,
  PARTES,
  faltantesPorFase,
  marcaDelSistemaDeSettings,
  validarSeccion,
  type Ficha,
} from "./ficha";

const SIN_MARCA = { logoUrl: null, colorPrincipal: null };

describe("ficha de la agencia (F1)", () => {
  it("la ficha vacía tiene todo pendiente en las cuatro partes", () => {
    const f = faltantesPorFase(FICHA_VACIA, SIN_MARCA);
    for (const parte of PARTES) expect(f[parte].length).toBeGreaterThan(0);
    expect(f.catalogo).toContain("marca_del_sistema.logo");
    expect(f.agente).toContain("canales.derivacion_telefono");
  });

  it("una ficha completa no tiene faltantes", () => {
    const ficha: Ficha = {
      marca: { tono: "Cercano y directo" },
      negocio: { zona_de_venta: ["Neuquén"], direccion: "Av. Siempreviva 742", horarios: "Lun a sáb 9 a 19", que_vende: "ambos" },
      canales: {
        sesion_whatsapp_ia: "00000000-0000-4000-8000-000000000001",
        derivacion_nombre: "Ana",
        derivacion_telefono: "+5492990000000",
      },
      contenido: { pilares: ["Stock"], formatos: ["reel"], publicaciones_por_semana: 3, quien_aprueba: "Ana" },
      pauta: { inversion_mensual: 100000, costo_por_conversacion_max: 500, frecuencia_max: 3, reporte_a: ["a@ejemplo.com"] },
    };
    const f = faltantesPorFase(ficha, { logoUrl: "https://x/logo.png", colorPrincipal: "#3874f9" });
    expect(f).toEqual({ contenido: [], catalogo: [], agente: [], pauta: [] });
  });

  it("un campo inválido devuelve el nombre del campo y una frase clara", () => {
    const r = validarSeccion("canales", { derivacion_telefono: "299 123" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.campo).toBe("canales.derivacion_telefono");
      expect(r.error.mensaje).toMatch(/código de país/);
    }
    const hex = validarSeccion("marca", { color_acento: "azul" });
    expect(!hex.ok && hex.error.campo).toBe("marca.color_acento");
  });

  it("un campo que no existe se rechaza con su nombre", () => {
    const r = validarSeccion("pauta", { presupuesto: 10 });
    expect(!r.ok && r.error.mensaje).toBe("Campo desconocido en pauta: presupuesto");
  });

  it("normaliza lo que escribe la persona: vacío es ausente, @ fuera, espacios del teléfono fuera", () => {
    const r = validarSeccion("canales", { instagram: "@autoventa.nqn", facebook: "  ", derivacion_telefono: "+54 9 299 123-4567" });
    expect(r).toEqual({ ok: true, datos: { instagram: "autoventa.nqn", derivacion_telefono: "+5492991234567" } });
    const c = validarSeccion("contenido", { pilares: ["Stock", ""], formatos: ["reel", "reel"], publicaciones_por_semana: "3" });
    expect(c).toEqual({ ok: true, datos: { pilares: ["Stock"], formatos: ["reel"], publicaciones_por_semana: 3 } });
  });

  it("logo y color principal salen de la marca del sistema, no de la ficha", () => {
    const m = marcaDelSistemaDeSettings(
      { branding: { logo_path: "org/abc/logo.png", accent_hex: "#3874f9" } },
      "https://supa.example/",
    );
    expect(m).toEqual({
      logoUrl: "https://supa.example/storage/v1/object/public/brand-logos/org/abc/logo.png",
      colorPrincipal: "#3874f9",
    });
    expect(marcaDelSistemaDeSettings({}, "https://supa.example")).toEqual(SIN_MARCA);
  });
});

describe("nadie lee la ficha sin pasar por lib/autoventa/ficha.ts", () => {
  const RAIZ = process.cwd();
  const PERMITIDOS = [
    "lib/autoventa/ficha.ts",
    "lib/database.types.ts",
    "supabase/",
    "tests/",
    "lib/autoventa/ficha.test.ts",
  ];
  const CARPETAS = ["app", "lib", "components", "hooks", "scripts"];

  function archivos(dir: string): string[] {
    let out: string[] = [];
    for (const nombre of readdirSync(dir)) {
      if (nombre === "node_modules" || nombre.startsWith(".")) continue;
      const ruta = join(dir, nombre);
      if (statSync(ruta).isDirectory()) out = out.concat(archivos(ruta));
      else if (/\.(ts|tsx|mts)$/.test(nombre)) out.push(ruta);
    }
    return out;
  }

  it("la tabla autoventa_fichas solo aparece en la puerta única", () => {
    const culpables = CARPETAS.flatMap((c) => archivos(join(RAIZ, c)))
      .map((r) => relative(RAIZ, r))
      .filter((r) => !PERMITIDOS.some((p) => r === p || r.startsWith(p)))
      .filter((r) => readFileSync(join(RAIZ, r), "utf8").includes("autoventa_fichas"));
    expect(culpables).toEqual([]);
  });
});
