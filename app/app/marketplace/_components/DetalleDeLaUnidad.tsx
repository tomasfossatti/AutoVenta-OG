"use client";

/** Todo lo que se necesita para publicar una unidad a mano, y el registro de lo que pasó (fork AutoVenta, 9918). */
import { useId, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  RAIZ_DE_MARKETPLACE,
  useCambiarUnidad,
  useUnidadDeMarketplace,
  type CambioDeUnidad,
  type DetalleDeUnidad,
} from "@/hooks/autoventa/useMarketplace";
import { useT } from "@/hooks/i18n/useT";
import type { Problema } from "@/lib/autoventa/contenido/reglas";
import type { Obligatorio, Recomendado } from "@/lib/autoventa/marketplace/paquete";
import { ENCUADRES, estaEnFacebook, LUCES, type Encuadre, type Luz, type Resultado } from "@/lib/autoventa/marketplace/reglas";
import {
  CARROCERIAS,
  COMBUSTIBLES,
  ROTULOS_DA_CARROCERIA,
  ROTULOS_DO_CAMBIO,
  ROTULOS_DO_COMBUSTIVEL,
  TRANSMISIONES,
} from "@/lib/catalogo/vehiculo";
import { copyToClipboard } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

import { DarDeBaja } from "./DarDeBaja";
import { ESTADO } from "./estado";

const DATO: Record<Obligatorio | Recomendado, string> = {
  marca: "Marca",
  modelo: "Modelo",
  anio: "Ano",
  kilometros: "Quilometragem",
  precio: "Preço",
  fotos: "Fotos",
  ubicacion: "Endereço da agência",
  whatsapp: "WhatsApp de vendas",
  carroceria: "Carroceria",
  combustible: "Combustível",
  transmision: "Câmbio",
};
const OPCIONES: Record<Recomendado, readonly (readonly [string, string])[]> = {
  carroceria: CARROCERIAS.map((c) => [c, ROTULOS_DA_CARROCERIA[c]] as const),
  combustible: COMBUSTIBLES.map((c) => [c, ROTULOS_DO_COMBUSTIVEL[c]] as const),
  transmision: TRANSMISIONES.map((c) => [c, ROTULOS_DO_CAMBIO[c]] as const),
};
const ENCUADRE: Record<Encuadre, string> = { arriba: "Parte de cima", centro: "Centro", abajo: "Parte de baixo" };
const LUZ: Record<Luz, string> = { original: "Original", suave: "Um pouco mais clara" };
const AVISO: Record<Problema["tipo"], string> = {
  palabra: "Usa uma palavra que a agência não quer",
  importe: "Traz um valor que não é o preço da unidade",
  kilometros: "Traz uma quilometragem que não é a da unidade",
  porcentaje: "Traz uma porcentagem para conferir",
  estado: "Afirma algo da unidade que é preciso confirmar",
  promesa: "Promete algo que não se pode garantir",
};
const CAMPO = "h-9 w-full rounded-md border bg-transparent px-3 text-sm";

export function DetalleDeLaUnidad({ productId, puedeEditarStock }: { productId: string; puedeEditarStock: boolean }) {
  const t = useT();
  const { data: u, isLoading, error, refetch } = useUnidadDeMarketplace(productId);

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (!u) {
    return (
      <div className="rounded-md border p-4 text-sm" role="alert">
        <p>{error?.message ?? t("Não foi possível carregar a unidade.")}</p>
        <Button className="mt-3" variant="outline" onClick={() => void refetch()}>
          {t("Tentar de novo")}
        </Button>
      </div>
    );
  }

  const completa = u.paquete.faltan.obligatorios.length === 0;
  return (
    <section className="flex min-w-0 flex-col gap-6" data-testid="marketplace-unidad" aria-label={u.paquete.titulo}>
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">{u.paquete.titulo}</h2>
        <Badge variant={ESTADO[u.estado].variante}>{t(ESTADO[u.estado].rotulo)}</Badge>
        {!u.disponible ? <Badge variant="warning">{t("Não está disponível no estoque")}</Badge> : null}
      </header>
      <Faltantes unidad={u} puedeEditarStock={puedeEditarStock} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Portada unidad={u} />
        <Datos unidad={u} />
      </div>
      <Descripcion unidad={u} />
      <Descarga unidad={u} habilitada={completa && u.disponible} />
      <Registrar unidad={u} habilitado={estaEnFacebook(u.estado) || (completa && u.disponible)} />
    </section>
  );
}

function useGuardar(u: DetalleDeUnidad) {
  const cambiar = useCambiarUnidad(u.product_id);
  const guardar = (cambio: CambioDeUnidad, aviso: string, alGuardar?: () => void) =>
    cambiar.mutate(cambio, {
      onSuccess: () => {
        toast.success(aviso);
        alGuardar?.();
      },
      onError: (e) => toast.error(e.message),
    });
  return { guardar, guardando: cambiar.isPending };
}

function useCopiar() {
  const t = useT();
  return async (texto: string) => {
    if (await copyToClipboard(texto)) toast.success(t("Copiado."));
    else toast.error(t("Não foi possível copiar. Selecione o texto e copie à mão."));
  };
}

// ─── Lo que falta ────────────────────────────────────────────────────────────

function Faltantes({ unidad: u, puedeEditarStock }: { unidad: DetalleDeUnidad; puedeEditarStock: boolean }) {
  const t = useT();
  const { guardar, guardando } = useGuardar(u);
  const [elegidos, setElegidos] = useState<Partial<Record<Recomendado, string>>>({});
  const { obligatorios, recomendados } = u.paquete.faltan;
  if (obligatorios.length === 0 && recomendados.length === 0) return null;

  const deLaAgencia = obligatorios.filter((c) => c === "ubicacion" || c === "whatsapp");
  const deLaUnidad = obligatorios.filter((c) => c !== "ubicacion" && c !== "whatsapp");
  const nombres = (cs: readonly Obligatorio[]) => cs.map((c) => t(DATO[c])).join(", ");
  const listos = recomendados.filter((c) => elegidos[c]);

  return (
    <div className="flex flex-col gap-4 rounded-md border p-4 text-sm" data-testid="marketplace-faltantes">
      {obligatorios.length > 0 ? (
        <div role="alert">
          <h3 className="font-semibold">{t("Falta completar antes de publicar")}</h3>
          {deLaUnidad.length > 0 ? (
            <p className="mt-1">
              {t("Na unidade")}: {nombres(deLaUnidad)}.{" "}
              {puedeEditarStock ? (
                <Link className="underline" href="/app/products">
                  {t("Abrir o estoque")}
                </Link>
              ) : (
                t("Peça a um gerente.")
              )}
            </p>
          ) : null}
          {deLaAgencia.length > 0 ? (
            <p className="mt-1">
              {t("Na ficha da agência")}: {nombres(deLaAgencia)}.{" "}
              {puedeEditarStock ? (
                <Link className="underline" href="/app/settings/ficha-de-la-agencia">
                  {t("Abrir a ficha")}
                </Link>
              ) : (
                t("Peça a um gerente.")
              )}
            </p>
          ) : null}
        </div>
      ) : null}
      {recomendados.length > 0 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            guardar(
              { accion: "completar", ...Object.fromEntries(listos.map((c) => [c, elegidos[c]])) },
              t("Dados salvos na ficha."),
              () => setElegidos({}),
            );
          }}
        >
          <h3 className="font-semibold">{t("O Facebook também pede estes dados")}</h3>
          <p className="mt-1 text-muted-foreground">{t("Ficam salvos na ficha da unidade. Se não tiver certeza, deixe sem informar.")}</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            {recomendados.map((c) => (
              <label key={c} className="w-44">
                {t(DATO[c])}
                <select
                  className={cn(CAMPO, "mt-1")}
                  value={elegidos[c] ?? ""}
                  onChange={(e) => setElegidos({ ...elegidos, [c]: e.target.value })}
                  data-testid={`marketplace-completar-${c}`}
                >
                  <option value="">{t("Sem informar")}</option>
                  {OPCIONES[c].map(([valor, rotulo]) => (
                    <option key={valor} value={valor}>
                      {t(rotulo)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <Button type="submit" variant="outline" disabled={guardando || listos.length === 0}>
              {t("Salvar dados")}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

// ─── La portada ──────────────────────────────────────────────────────────────

function Portada({ unidad: u }: { unidad: DetalleDeUnidad }) {
  const t = useT();
  const { guardar, guardando } = useGuardar(u);
  const p = u.portada;
  // Lo que cambia el dibujo cambia la dirección, y el navegador vuelve a pedirlo.
  const version = [u.updated_at, p.foto, u.paquete.titulo, u.paquete.precio, u.paquete.tipo_de_precio].join("|");
  const src = `${RAIZ_DE_MARKETPLACE}/${u.product_id}/portada?v=${encodeURIComponent(version)}`;
  const [fallo, setFallo] = useState<string | null>(null);
  const cambiar = (cambio: Partial<DetalleDeUnidad["portada"]>) =>
    guardar({ accion: "preparar", updated_at: u.updated_at, portada: { ...p, ...cambio } }, t("Capa atualizada."));

  return (
    <div className="flex flex-col gap-3 text-sm">
      <h3 className="font-semibold">{t("Capa")}</h3>
      {p.foto && fallo !== src ? (
        // eslint-disable-next-line @next/next/no-img-element -- se dibuja en cada pedido y no se guarda
        <img
          src={src}
          alt={`${t("Capa")}: ${u.paquete.titulo}, ${u.paquete.precio}`}
          width={1080}
          height={1080}
          className={cn("aspect-square h-auto w-full max-w-md rounded-md border", guardando && "opacity-60")}
          onError={() => setFallo(src)}
          data-testid="marketplace-portada"
        />
      ) : (
        <p className="rounded-md border border-dashed p-6 text-muted-foreground">
          {t("Não foi possível criar a capa. Confira se a unidade tem fotos.")}
        </p>
      )}
      {u.fotos.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("Foto da capa")}>
          {u.fotos.map((f, i) => (
            <button
              key={f.camino}
              type="button"
              disabled={guardando}
              aria-pressed={f.camino === p.foto}
              aria-label={`${t("Foto")} ${i + 1}`}
              className={cn("rounded-sm border-2 border-transparent", f.camino === p.foto && "border-accent")}
              onClick={() => cambiar({ foto: f.camino })}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada del Storage, vence en una hora */}
              <img src={f.url ?? ""} alt="" className="h-12 w-16 rounded-sm object-cover" />
            </button>
          ))}
        </div>
      ) : null}
      {p.foto ? (
        <div className="flex max-w-md gap-3">
          <label className="flex-1">
            {t("Parte da foto que aparece")}
            <select
              className={cn(CAMPO, "mt-1")}
              value={p.encuadre}
              disabled={guardando}
              onChange={(e) => cambiar({ encuadre: e.target.value as Encuadre })}
              data-testid="marketplace-encuadre"
            >
              {ENCUADRES.map((e) => (
                <option key={e} value={e}>
                  {t(ENCUADRE[e])}
                </option>
              ))}
            </select>
          </label>
          <label className="flex-1">
            {t("Luz")}
            <select
              className={cn(CAMPO, "mt-1")}
              value={p.luz}
              disabled={guardando}
              onChange={(e) => cambiar({ luz: e.target.value as Luz })}
              data-testid="marketplace-luz"
            >
              {LUCES.map((l) => (
                <option key={l} value={l}>
                  {t(LUZ[l])}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      <p className="text-muted-foreground">{t("As fotos originais não mudam.")}</p>
    </div>
  );
}

// ─── Los casilleros del formulario ───────────────────────────────────────────

function Datos({ unidad: u }: { unidad: DetalleDeUnidad }) {
  const t = useT();
  const copiar = useCopiar();
  return (
    <div className="flex flex-col gap-3 text-sm">
      <h3 className="font-semibold">{t("Dados para o formulário do Facebook")}</h3>
      <dl className="divide-y rounded-md border">
        {u.paquete.campos.map((c) => (
          <div key={c.clave} className="flex items-center gap-3 px-3 py-2" data-testid={`marketplace-campo-${c.clave}`}>
            <dt className="w-36 shrink-0 text-muted-foreground">{c.en_facebook}</dt>
            <dd className="min-w-0 flex-1 break-words font-medium">
              {c.valor ?? <span className="font-normal text-muted-foreground">{t("Falta na ficha")}</span>}
            </dd>
            {c.valor !== null ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`${t("Copiar")}: ${c.en_facebook}`}
                onClick={() => void copiar(c.valor!)}
              >
                {t("Copiar")}
              </Button>
            ) : null}
          </div>
        ))}
      </dl>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <li className={u.paquete.moneda === "USD" ? "font-medium text-foreground" : undefined}>
          {u.paquete.moneda === "USD"
            ? t("O preço está em dólares. Confira a moeda no formulário: o AutoVenta não converte.")
            : t("O preço está em pesos. Confira a moeda no formulário.")}
        </li>
        {u.paquete.tipo_de_precio === "entrega" ? (
          <li className="font-medium text-foreground">{t("Esse valor é a entrega, não o total. O texto e a capa já dizem isso.")}</li>
        ) : null}
        <li>{t("O estado do auto e o título limpo são escolha sua: o AutoVenta não tem esses dados.")}</li>
        <li>{t("Não use Promover: é propaganda paga.")}</li>
      </ul>
    </div>
  );
}

// ─── La descripción ──────────────────────────────────────────────────────────

function Descripcion({ unidad: u }: { unidad: DetalleDeUnidad }) {
  const t = useT();
  const id = useId();
  const copiar = useCopiar();
  const { guardar, guardando } = useGuardar(u);
  /** `null` es que no se está editando. No depende de `updated_at`: cambiar la portada no se lleva el texto. */
  const [borrador, setBorrador] = useState<string | null>(null);
  const { descripcion, descripcion_editable, avisos } = u.paquete;

  return (
    <div className="flex flex-col gap-3 text-sm">
      <h3 className="font-semibold">{t("Descrição")}</h3>
      {avisos.length > 0 ? (
        <ul className="rounded-md bg-warning-bg p-3 text-warning-fg" data-testid="marketplace-avisos">
          {avisos.map((a, i) => (
            <li key={i}>
              {t(AVISO[a.tipo])}: «{a.detalle}»
            </li>
          ))}
        </ul>
      ) : null}
      {borrador === null ? (
        <>
          <p className="whitespace-pre-line rounded-md border p-4" data-testid="marketplace-descripcion">
            {descripcion}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => void copiar(descripcion)}>
              {t("Copiar descrição")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setBorrador(descripcion_editable)}>
              {t("Editar texto")}
            </Button>
            {u.descripcion_editada ? (
              <Button
                type="button"
                variant="ghost"
                disabled={guardando}
                onClick={() => guardar({ accion: "preparar", updated_at: u.updated_at, descripcion: null }, t("Voltou o texto automático."))}
              >
                {t("Voltar ao texto automático")}
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            guardar({ accion: "preparar", updated_at: u.updated_at, descripcion: borrador }, t("Texto salvo."), () => setBorrador(null));
          }}
        >
          <Label htmlFor={id}>{t("O preço e o WhatsApp são colocados sozinhos: não faz falta escrevê-los.")}</Label>
          <Textarea id={id} rows={12} maxLength={4000} value={borrador} onChange={(e) => setBorrador(e.target.value)} />
          <div className="flex gap-2">
            <Button type="submit" disabled={guardando}>
              {t("Salvar texto")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setBorrador(null)}>
              {t("Cancelar")}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

// ─── La descarga ─────────────────────────────────────────────────────────────

function Descarga({ unidad: u, habilitada }: { unidad: DetalleDeUnidad; habilitada: boolean }) {
  const t = useT();
  const [bajando, setBajando] = useState(false);
  const bajar = async () => {
    setBajando(true);
    try {
      const r = await fetch(`${RAIZ_DE_MARKETPLACE}/${u.product_id}/descarga`, { cache: "no-store" });
      if (!r.ok) {
        const cuerpo = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(cuerpo?.error?.message);
      }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "marketplace.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      toast.error((e as Error).message || t("Não foi possível baixar as fotos. Tente de novo."));
    } finally {
      setBajando(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <Button type="button" disabled={!habilitada || bajando} onClick={() => void bajar()}>
        {bajando ? t("Preparando…") : t("Baixar fotos e texto")}
      </Button>
      <p className="text-muted-foreground">
        {habilitada
          ? t("Um ZIP com a capa, as fotos em ordem e os dados.")
          : u.disponible
            ? t("Complete os dados que faltam para baixar.")
            : t("A unidade já não está disponível no estoque.")}
      </p>
    </div>
  );
}

// ─── El registro ─────────────────────────────────────────────────────────────

function Registrar({ unidad: u, habilitado }: { unidad: DetalleDeUnidad; habilitado: boolean }) {
  const t = useT();
  const id = useId();
  const { guardar, guardando } = useGuardar(u);
  /** Solo lo que la persona tocó; lo demás sigue lo guardado. */
  const [tocado, setTocado] = useState<{ estado?: Resultado; perfil?: string; link?: string; motivo?: string }>({});
  const estado = tocado.estado ?? (u.estado === "publicada" || u.estado === "rechazada" ? u.estado : "en_revision");
  const perfil = tocado.perfil ?? u.perfil ?? "";
  const link = tocado.link ?? u.link ?? "";
  const motivo = tocado.motivo ?? u.motivo ?? "";

  return (
    <form
      className="flex flex-col gap-3 rounded-md border p-4 text-sm"
      data-testid="marketplace-registrar"
      onSubmit={(e) => {
        e.preventDefault();
        guardar(
          { accion: "registrar", updated_at: u.updated_at, estado, perfil, link, motivo: estado === "rechazada" ? motivo : "" },
          t("Publicação registrada."),
          () => setTocado({}),
        );
      }}
    >
      <div>
        <h3 className="font-semibold">{t("Registrar publicação")}</h3>
        <p className="mt-1 text-muted-foreground">
          {t("Depois de publicar, conte aqui como ficou. Assim ninguém a publica duas vezes e, quando for vendida, ela aparece no topo da lista para remover.")}
        </p>
      </div>
      <fieldset disabled={!habilitado || guardando} className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor={`${id}-perfil`}>{t("Perfil do Facebook")}</Label>
          <Input
            id={`${id}-perfil`}
            className="mt-1"
            required
            maxLength={120}
            value={perfil}
            onChange={(e) => setTocado({ ...tocado, perfil: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-estado`}>{t("Como ficou")}</Label>
          <select
            id={`${id}-estado`}
            className={cn(CAMPO, "mt-1")}
            value={estado}
            onChange={(e) => setTocado({ ...tocado, estado: e.target.value as Resultado })}
          >
            <option value="en_revision">{t(ESTADO.en_revision.rotulo)}</option>
            <option value="publicada">{t(ESTADO.publicada.rotulo)}</option>
            <option value="rechazada">{t(ESTADO.rechazada.rotulo)}</option>
          </select>
        </div>
        <div>
          <Label htmlFor={`${id}-link`}>{t("Link da publicação (opcional)")}</Label>
          <Input
            id={`${id}-link`}
            className="mt-1"
            type="url"
            maxLength={500}
            placeholder="https://www.facebook.com/marketplace/item/…"
            value={link}
            onChange={(e) => setTocado({ ...tocado, link: e.target.value })}
          />
        </div>
        {estado === "rechazada" ? (
          <div className="sm:col-span-3">
            <Label htmlFor={`${id}-motivo`}>{t("O que o Facebook disse (opcional)")}</Label>
            <Input
              id={`${id}-motivo`}
              className="mt-1"
              maxLength={500}
              value={motivo}
              onChange={(e) => setTocado({ ...tocado, motivo: e.target.value })}
            />
          </div>
        ) : null}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!habilitado || guardando}>
          {estaEnFacebook(u.estado) ? t("Atualizar registro") : t("Registrar publicação")}
        </Button>
        {estaEnFacebook(u.estado) && u.registro_id && u.updated_at ? (
          <>
            {u.link ? (
              <Button asChild size="sm" variant="ghost">
                <a href={u.link} target="_blank" rel="noopener noreferrer">
                  {t("Abrir no Facebook")}
                </a>
              </Button>
            ) : null}
            <DarDeBaja id={u.registro_id} updatedAt={u.updated_at} titulo={u.paquete.titulo} />
          </>
        ) : null}
      </div>
    </form>
  );
}
