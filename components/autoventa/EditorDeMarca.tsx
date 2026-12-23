"use client";

/**
 * El editor de la marca de la agencia (fork AutoVenta): logo, los tres colores que
 * salen de él, los datos del pie y una vista previa del catálogo web. Es el mismo
 * en el paso "Tu marca" del alta y en Catálogo › Logo, colores y datos.
 *
 * Los colores se leen del archivo EN ESTE NAVEGADOR (`coloresDelLogo`) apenas se
 * elige, y no se guarda nada hasta que la persona aprieta el botón.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { toast } from "sonner";

import "@/app/catalogo/catalogo-web.css";
import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/hooks/i18n/useT";
import {
  coloresDelLogo,
  COLORES_NEUTROS,
  variablesDelCatalogo,
  type ColoresDelLogo,
  type ColoresDeMarca,
} from "@/lib/autoventa/colores-del-logo";
import { apiClient } from "@/lib/api/client";
import type { MarcaParaEditar } from "@/lib/autoventa/marca";
import { pixelesDelLogo } from "@/lib/autoventa/pixeles-del-logo";
import { ajustarLogo } from "@/lib/branding/ajuste-de-logo";
import { lonaDoNavegador } from "@/lib/branding/lona-do-navegador";

const PAPELES = [
  { clave: "fondo", nombre: "Fundo", donde: "Atrás do logo" },
  { clave: "principal", nombre: "Principal", donde: "Capa e faixas" },
  { clave: "detalle", nombre: "Detalhes", donde: "Etiquetas e linhas" },
] as const satisfies ReadonlyArray<{ clave: keyof ColoresDeMarca; nombre: string; donde: string }>;

const OFERTAS = [
  { clave: "financia", etiqueta: "Financiamos" },
  { clave: "toma_usados", etiqueta: "Recebemos usados" },
  { clave: "garantia_escrita", etiqueta: "Damos garantia por escrito" },
] as const;

/** El error de la API trae la frase para la persona; sin ella, va la genérica. */
async function fraseDelError(r: Response, generica: string): Promise<string> {
  const cuerpo = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
  return cuerpo?.error?.message ?? generica;
}

export function EditorDeMarca({
  inicial,
  textoDeGuardar,
  alGuardar,
  alSaltear,
}: {
  inicial: MarcaParaEditar;
  textoDeGuardar: string;
  alGuardar: () => void | Promise<void>;
  /** Solo en el alta: seguir sin cargar nada. */
  alSaltear?: () => Promise<void>;
}) {
  const t = useT();
  const { colores: coloresIniciales, logoUrl: logoInicial, ...datosIniciales } = inicial;
  const [datos, setDatos] = useState(datosIniciales);
  const [colores, setColores] = useState<ColoresDeMarca | null>(coloresIniciales);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [logo, setLogo] = useState<string | null>(logoInicial);
  const [leidos, setLeidos] = useState<ColoresDelLogo | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const urlLocal = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (urlLocal.current) URL.revokeObjectURL(urlLocal.current);
    },
    [],
  );

  const poner = (parcial: Partial<typeof datos>) => setDatos((d) => ({ ...d, ...parcial }));

  async function leerColores(imagen: Blob) {
    try {
      const c = coloresDelLogo(await pixelesDelLogo(imagen));
      setLeidos(c);
      setColores({ fondo: c.fondo, principal: c.principal, detalle: c.detalle });
    } catch {
      toast.error(t("Não consegui ler as cores desta imagem. Escolha-as à mão."));
    }
  }

  async function elegir(elegido: File) {
    if (!/^image\/(png|jpeg)$/.test(elegido.type)) {
      toast.error(t("O logo precisa ser uma imagem PNG ou JPG."));
      return;
    }
    if (urlLocal.current) URL.revokeObjectURL(urlLocal.current);
    urlLocal.current = URL.createObjectURL(elegido);
    setArchivo(elegido);
    setLogo(urlLocal.current);
    await leerColores(elegido);
  }

  async function delLogoGuardado() {
    try {
      const r = await fetch(logo!);
      if (!r.ok) throw new Error(String(r.status));
      await leerColores(await r.blob());
    } catch {
      toast.error(t("Não consegui abrir o logo salvo. Suba-o de novo."));
    }
  }

  async function guardar() {
    setOcupado(true);
    try {
      if (archivo) {
        const ajuste = await ajustarLogo(archivo, lonaDoNavegador);
        if (ajuste.recusar) {
          toast.error(t("O logo precisa ter até 512 KB. Arquivo maior vai inteiro para o navegador em toda página."));
          return;
        }
        const cuerpo = new FormData();
        cuerpo.set("escopo", "organizacao");
        cuerpo.set("tema", "claro");
        cuerpo.set("file", ajuste.arquivo);
        const r = await fetch("/api/v1/marca/logo", { method: "POST", body: cuerpo });
        if (!r.ok) {
          toast.error(await fraseDelError(r, t("Não consegui salvar o logo. Tente de novo.")));
          return;
        }
        // Ya está guardado: si lo que sigue falla, reintentar no lo sube otra vez.
        setArchivo(null);
      }
      try {
        await apiClient.put("/api/v1/autoventa/marca", { ...datos, ...(colores ? { colores } : {}) });
      } catch (e) {
        showApiError(e);
        return;
      }
      await alGuardar();
    } finally {
      setOcupado(false);
    }
  }

  const enVigor = colores ?? COLORES_NEUTROS;
  const cambiados = leidos && PAPELES.some((p) => leidos[p.clave] !== enVigor[p.clave]);

  return (
    <form
      className="space-y-6"
      data-testid="editor-de-marca"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <section className="space-y-4 rounded-lg border bg-background p-5">
        <div className="space-y-2">
          <Label htmlFor="marca-nombre">{t("Nome da agência")}</Label>
          <Input
            id="marca-nombre"
            value={datos.nombre}
            onChange={(e) => poner({ nombre: e.target.value })}
            minLength={2}
            maxLength={120}
            required
          />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium leading-none">{t("Logo")}</p>
          <div className="flex flex-wrap items-center gap-4">
            {logo ? (
              <span className="grid h-20 w-40 place-items-center rounded-md border p-2" style={{ background: enVigor.fondo }}>
                {/* Un archivo recién elegido (blob:) o el logo del bucket de quien hospeda. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logo} alt={t("Logo")} className="max-h-16 max-w-36 object-contain" data-testid="marca-logo-actual" />
              </span>
            ) : null}
            {/* El botón del navegador habla el idioma del navegador; este, el de la pantalla. */}
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border bg-background px-4 text-sm font-medium focus-within:ring-2 focus-within:ring-ring hover:bg-muted">
              {logo ? t("Trocar o logo") : t("Escolher o logo")}
              <input
                id="marca-logo"
                type="file"
                accept="image/png,image/jpeg"
                aria-label={t("Logo")}
                disabled={ocupado}
                onChange={(e) => {
                  const elegido = e.target.files?.[0];
                  e.target.value = "";
                  if (elegido) void elegir(elegido);
                }}
                className="sr-only"
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("PNG ou JPG. Com fundo transparente fica melhor. As cores saem dele sozinhas.")}
          </p>
        </div>
      </section>

      <section className="space-y-4 rounded-lg border bg-background p-5">
        <div>
          <h3 className="font-semibold">{t("Cores")}</h3>
          <p className="text-sm text-muted-foreground">
            {colores
              ? t("Toque numa cor para trocá-la. O texto por cima se ajusta sozinho para que se leia.")
              : t("Suba o logo e propomos três cores. Também pode escolhê-las à mão.")}
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {PAPELES.map((p) => (
            <label key={p.clave} className="flex cursor-pointer items-center gap-3 rounded-md border p-3 text-sm">
              <input
                type="color"
                value={enVigor[p.clave]}
                onChange={(e) => setColores({ ...enVigor, [p.clave]: e.target.value })}
                className="h-11 w-11 shrink-0 cursor-pointer rounded-sm border bg-transparent p-0"
                data-testid={`marca-color-${p.clave}`}
              />
              <span>
                <span className="block font-medium">{t(p.nombre)}</span>
                <span className="block text-muted-foreground">{t(p.donde)}</span>
              </span>
            </label>
          ))}
        </div>
        {leidos?.sinColor ? (
          <p className="text-sm" data-testid="marca-sin-color">
            {t("O logo não tem cores além de preto, branco ou cinza. Escolha a de detalhes se a sua agência usa alguma.")}
          </p>
        ) : null}
        {leidos && cambiados ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setColores({ fondo: leidos.fondo, principal: leidos.principal, detalle: leidos.detalle })}
          >
            {t("Voltar às do logo")}
          </Button>
        ) : !leidos && logo ? (
          <Button type="button" variant="outline" size="sm" onClick={() => void delLogoGuardado()}>
            {t("Tirar as cores do logo")}
          </Button>
        ) : null}
      </section>

      <section className="space-y-4 rounded-lg border bg-background p-5">
        <div>
          <h3 className="font-semibold">{t("O que quem compra quer saber")}</h3>
          <p className="text-sm text-muted-foreground">
            {t("Tudo é opcional. O que você deixar vazio não aparece na página.")}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="marca-direccion">{t("Endereço")}</Label>
            <Input
              id="marca-direccion"
              value={datos.direccion}
              onChange={(e) => poner({ direccion: e.target.value })}
              maxLength={200}
              autoComplete="street-address"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="marca-instagram">Instagram</Label>
            <Input
              id="marca-instagram"
              value={datos.instagram}
              onChange={(e) => poner({ instagram: e.target.value })}
              maxLength={200}
              placeholder="@tuagencia"
              autoCapitalize="none"
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="marca-horarios">{t("Horários")}</Label>
            <textarea
              id="marca-horarios"
              value={datos.horarios}
              onChange={(e) => poner({ horarios: e.target.value })}
              maxLength={300}
              rows={2}
              placeholder={t("Segunda a sexta, 9 às 19")}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
          {OFERTAS.map((o) => (
            <label key={o.clave} className="flex min-h-8 items-center gap-2">
              <input
                type="checkbox"
                checked={datos[o.clave]}
                onChange={(e) => poner({ [o.clave]: e.target.checked })}
                className="h-4 w-4"
              />
              {t(o.etiqueta)}
            </label>
          ))}
        </div>
      </section>

      <section aria-label={t("Como vai ficar o seu catálogo")} className="space-y-2">
        <h3 className="font-semibold">{t("Como vai ficar o seu catálogo")}</h3>
        <VistaPrevia nombre={datos.nombre} logo={logo} colores={enVigor} />
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {alSaltear ? (
          <Button
            type="button"
            variant="ghost"
            disabled={ocupado}
            data-testid="marca-saltear"
            onClick={() => {
              setOcupado(true);
              void alSaltear().finally(() => setOcupado(false));
            }}
          >
            {t("Faço isso depois")}
          </Button>
        ) : null}
        <Button type="submit" disabled={ocupado} data-testid="marca-guardar">
          {ocupado ? t("Salvando…") : textoDeGuardar}
        </Button>
      </div>
    </form>
  );
}

/** Un recorte del catálogo con las mismas clases que la página pública. */
function VistaPrevia({ nombre, logo, colores }: { nombre: string; logo: string | null; colores: ColoresDeMarca }) {
  const t = useT();
  return (
    <div
      className="cw overflow-hidden rounded-lg border"
      style={{ ...variablesDelCatalogo(colores), minHeight: 0 } as CSSProperties}
      data-testid="marca-vista-previa"
      aria-hidden="true"
    >
      <div className="cw-cabecera">
        <div className="cw-ancho">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="cw-logo" />
          ) : (
            <span className="cw-nombre">{nombre || t("Nome da agência")}</span>
          )}
        </div>
      </div>
      <div className="cw-portada">
        <div className="cw-ancho">
          <p className="cw-nombre">{t("Seu próximo veículo está aqui")}</p>
        </div>
      </div>
      <div className="cw-ancho" style={{ paddingBlock: 16 }}>
        <div className="cw-auto" style={{ maxWidth: 320 }}>
          <div className="cw-foto">
            {t("Sua foto")}
            <span className="cw-sello">{t("Recém-chegado")}</span>
          </div>
          <div className="cw-datos">
            <b>{t("Veículo de exemplo")}</b>
            <span className="cw-whatsapp">{t("Consultar por esta unidade")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
