"use client";

import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { copyToClipboard } from "@/lib/clipboard";
import type { ConfiguracaoDoCatalogoWeb } from "@/lib/autoventa/catalogo-web";

/**
 * CATÁLOGO WEB — fork AutoVenta (migration 9910). A tarjeta da tela do catálogo
 * que publica as unidades disponíveis numa página aberta, `/catalogo/<slug>`.
 *
 * Mora AQUI, e não numa tela nova, porque o estoque já é gerido nesta tela: a
 * página pública é só outra forma de mostrar o mesmo catálogo, e um segundo
 * painel para a web acabaria com preço diferente do que o agente responde.
 *
 * Quem lê vê o estado e o link; mudar é gerente para cima (a rota e a RLS
 * cobram de novo).
 */
export function CatalogoWeb({
  inicial,
  caminho,
  endereco,
  sugerido,
  podeEditar,
  podeEditarMarca,
}: {
  inicial: ConfiguracaoDoCatalogoWeb;
  caminho: string | null;
  /** O endereço completo, montado no servidor com a URL pública da instalação. */
  endereco: string | null;
  sugerido: string | null;
  podeEditar: boolean;
  /** Logo, colores y datos: solo administrador, como la marca del sistema. */
  podeEditarMarca: boolean;
}) {
  const t = useT();
  const [salvo, setSalvo] = React.useState(inicial);
  const [habilitado, setHabilitado] = React.useState(inicial.habilitado);
  const [whatsapp, setWhatsapp] = React.useState(inicial.whatsapp ?? "");
  const [mostrarPrecio, setMostrarPrecio] = React.useState(inicial.mostrar_precio);
  const [ocupado, setOcupado] = React.useState(false);
  const mudou =
    habilitado !== salvo.habilitado ||
    whatsapp.trim() !== (salvo.whatsapp ?? "") ||
    mostrarPrecio !== salvo.mostrar_precio;

  async function salvar() {
    setOcupado(true);
    try {
      const r = await apiClient.put<{ data: ConfiguracaoDoCatalogoWeb }>("/api/v1/autoventa/catalogo-web", {
        habilitado,
        whatsapp: whatsapp.trim() === "" ? null : whatsapp,
        mostrar_precio: mostrarPrecio,
      });
      const novo = { habilitado: r.data.habilitado, whatsapp: r.data.whatsapp, mostrar_precio: r.data.mostrar_precio };
      setSalvo(novo);
      setWhatsapp(novo.whatsapp ?? "");
      toast.success(t("Catálogo web salvo."));
    } catch (e) {
      showApiError(e);
    } finally {
      setOcupado(false);
    }
  }

  async function copiar() {
    if (!endereco) return;
    // Fora de contexto seguro (VPS em http) o helper cai no execCommand; se nem
    // assim copiar, o link segue visível na tarjeta para copiar à mão.
    if (await copyToClipboard(endereco)) toast.success(t("Link copiado."));
  }

  return (
    <section className="mb-6 rounded-lg border p-4 text-sm" data-testid="catalogo-web">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 className="font-medium">{t("Catálogo web")}</h2>
          <p className="mt-1 text-muted-foreground">
            {t(
              "Uma página pública com as unidades disponíveis, para compartilhar nas redes e no WhatsApp. Ela se atualiza sozinha com este catálogo.",
            )}
          </p>
        </div>
        <label className="flex items-center gap-2 font-medium">
          <Switch
            checked={habilitado}
            onCheckedChange={setHabilitado}
            disabled={!podeEditar || ocupado}
            data-testid="catalogo-web-publicar"
          />
          {t("Publicar o catálogo web")}
        </label>
      </div>

      {endereco ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <code className="break-all rounded-md bg-muted px-2 py-1" data-testid="catalogo-web-link">
            {endereco}
          </code>
          {salvo.habilitado ? (
            <>
              <Button variant="outline" size="sm" onClick={() => void copiar()}>
                {t("Copiar o link")}
              </Button>
              <Button variant="outline" size="sm" asChild>
                <a href={caminho ?? "#"} target="_blank" rel="noopener noreferrer">
                  {t("Abrir a página")}
                </a>
              </Button>
            </>
          ) : (
            <span className="text-muted-foreground">
              {t("A página está desligada. Ninguém consegue abrir o link até você publicar.")}
            </span>
          )}
        </div>
      ) : null}

      {podeEditarMarca ? (
        <Button variant="outline" size="sm" className="mt-3" asChild>
          <Link href="/app/products/aspecto" data-testid="catalogo-web-aspecto">
            {t("Editar logo, cores e dados do catálogo web")}
          </Link>
        </Button>
      ) : null}

      {podeEditar ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="catalogo-web-whatsapp" className="block font-medium">
              {t("Número do botão de WhatsApp")}
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="catalogo-web-whatsapp"
                inputMode="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="5493511234567"
                className="h-9 w-full max-w-xs rounded-md border px-3"
                data-testid="catalogo-web-whatsapp"
              />
              {sugerido && whatsapp.replace(/\D/g, "") !== sugerido ? (
                <Button variant="ghost" size="sm" onClick={() => setWhatsapp(sugerido)}>
                  {t("Usar o número conectado")}
                </Button>
              ) : null}
            </div>
            <p className="text-muted-foreground">
              {t("Com código do país, por exemplo 5493511234567. Sem número, a página não mostra o botão.")}
            </p>
          </div>
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 font-medium">
              <Switch
                checked={mostrarPrecio}
                onCheckedChange={setMostrarPrecio}
                disabled={ocupado}
                data-testid="catalogo-web-precio"
              />
              {t("Mostrar preços")}
            </label>
            <p className="text-muted-foreground">{t("Desligado, cada unidade aparece com “Consultar preço”.")}</p>
            <p className="text-muted-foreground">{t("Só aparecem as unidades com ficha em estado Disponível.")}</p>
          </div>
          <div className="sm:col-span-2">
            <Button disabled={ocupado || !mudou} onClick={() => void salvar()} data-testid="catalogo-web-salvar">
              {ocupado ? t("Salvando…") : t("Salvar catálogo web")}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
