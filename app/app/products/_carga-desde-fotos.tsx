"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import {
  codigoSugerido,
  FOTOS_POR_LECTURA,
  TEXTO_MAXIMO,
  type BorradorDeUnidad,
  type CampoDelBorrador,
} from "@/lib/autoventa/carga-desde-fotos";
import { fotosParaCargar } from "@/lib/autoventa/stock-por-whatsapp";
import { TAMANHO_MAXIMO_DA_FOTO } from "@/lib/catalogo/fotos";
import type { MonedaDelVehiculo } from "@/lib/catalogo/vehiculo";
import { precoParaCentavos } from "@/lib/schemas/produtos";

import { CamposDaFicha, fichaDoRascunho, rascunhoDaFicha, type RascunhoDaFicha } from "./_ficha-del-vehiculo";
import { FotosDelGrupo, urlDeLaFoto, type LoteDelGrupo } from "./_fotos-del-grupo";

/**
 * CARGAR UN AUTO DESDE FOTOS — fork AutoVenta, etapa 2 del stock por fotos.
 *
 * La agencia sube las fotos que le mandaron (y, si quiere, el texto del
 * mensaje), la IA propone la ficha y la persona la revisa acá mismo. Recién al
 * confirmar se crea la unidad, con las rutas de siempre: primero el producto
 * con su ficha, después las fotos en el mismo orden. La IA nunca guarda nada.
 *
 * Vive en un archivo propio y entra a la pantalla por el mismo hueco que la
 * tarjeta del catálogo web (`page.tsx`), para no tocar `_client.tsx`.
 *
 * Etapa 3: las fotos también pueden venir del grupo de WhatsApp del stock
 * (`_fotos-del-grupo.tsx`). El lote elegido entra acá como si la persona
 * hubiera subido esas fotos y pegado el texto; al crear la unidad, el lote se
 * marca como cargado y sale de la lista.
 */

const ROTULO_DEL_CAMPO: Record<CampoDelBorrador, string> = {
  marca: "Marca",
  modelo: "Modelo",
  anio: "Ano",
  kilometros: "Quilometragem",
  precio: "Preço",
  combustible: "Combustível",
  transmision: "Câmbio",
  color: "Cor",
};

interface FotoElegida {
  archivo: File;
  url: string;
}

interface Formulario {
  nombre: string;
  codigo: string;
  marca: string;
  precio: string;
  descripcion: string;
}

type RespuestaDeLectura =
  | { leida: true; borrador: BorradorDeUnidad }
  | { leida: false; motivo: string; mensaje: string };

function sufijoAlAzar(): string {
  return Math.random().toString(36).slice(2, 6).padEnd(4, "0");
}

export function CargaDesdeFotos() {
  const t = useT();
  const router = useRouter();
  const entradaRef = React.useRef<HTMLInputElement>(null);
  const [fotos, setFotos] = React.useState<FotoElegida[]>([]);
  const [texto, setTexto] = React.useState("");
  const [leyendo, setLeyendo] = React.useState(false);
  const [creando, setCreando] = React.useState(false);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const [borrador, setBorrador] = React.useState<BorradorDeUnidad | null>(null);
  const [formulario, setFormulario] = React.useState<Formulario | null>(null);
  const [ficha, setFicha] = React.useState<RascunhoDaFicha>(() => rascunhoDaFicha());
  const [moneda, setMoneda] = React.useState<MonedaDelVehiculo>("ARS");
  // Etapa 3: el lote del grupo que está en la tarjeta, y el que se está bajando.
  const [origen, setOrigen] = React.useState<LoteDelGrupo | null>(null);
  const [bajando, setBajando] = React.useState<string | null>(null);
  const [recarga, setRecarga] = React.useState(0);

  // Las vistas previas son URLs del navegador: se liberan al salir.
  const fotosRef = React.useRef(fotos);
  React.useEffect(() => {
    fotosRef.current = fotos;
  }, [fotos]);
  React.useEffect(() => () => fotosRef.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  function reiniciar() {
    fotos.forEach((f) => URL.revokeObjectURL(f.url));
    setFotos([]);
    setTexto("");
    setAviso(null);
    setBorrador(null);
    setFormulario(null);
    setFicha(rascunhoDaFicha());
    setMoneda("ARS");
    setOrigen(null);
    if (entradaRef.current) entradaRef.current.value = "";
  }

  /** Baja las fotos del lote como archivos y las pone en la tarjeta, con el texto que vino con ellas. */
  async function cargarLote(lote: LoteDelGrupo) {
    setBajando(lote.id);
    try {
      const nuevas: FotoElegida[] = [];
      let sinLlegar = 0;
      for (const [i, id] of fotosParaCargar(lote).entries()) {
        const res = await fetch(urlDeLaFoto(id)).catch(() => null);
        if (!res?.ok) {
          sinLlegar += 1;
          continue;
        }
        const blob = await res.blob();
        if (blob.type !== "image/jpeg" && blob.type !== "image/png") continue;
        const archivo = new File([blob], `whatsapp-${i + 1}.${blob.type === "image/png" ? "png" : "jpg"}`, { type: blob.type });
        nuevas.push({ archivo, url: URL.createObjectURL(archivo) });
      }
      if (nuevas.length === 0) {
        toast.error(t("Não consegui trazer as fotos deste lote. Tente de novo em um minuto."));
        return;
      }
      if (sinLlegar > 0) toast.warning(t("Algumas fotos ainda estão chegando do WhatsApp e ficaram de fora."));
      fotos.forEach((f) => URL.revokeObjectURL(f.url));
      setFotos(nuevas);
      setTexto((lote.texto ?? "").slice(0, TEXTO_MAXIMO));
      setAviso(null);
      setOrigen(lote);
    } finally {
      setBajando(null);
    }
  }

  function agregar(lista: FileList | null) {
    if (!lista) return;
    const nuevas: FotoElegida[] = [];
    for (const archivo of Array.from(lista)) {
      if (fotos.length + nuevas.length >= FOTOS_POR_LECTURA) {
        toast.error(t("Cada produto tem no máximo 5 fotos."));
        break;
      }
      if (archivo.type !== "image/jpeg" && archivo.type !== "image/png") {
        toast.error(t("A foto precisa ser JPG ou PNG."));
        continue;
      }
      if (archivo.size > TAMANHO_MAXIMO_DA_FOTO) {
        toast.error(t("A foto precisa ter até 5 MB."));
        continue;
      }
      nuevas.push({ archivo, url: URL.createObjectURL(archivo) });
    }
    setFotos((v) => [...v, ...nuevas]);
    if (entradaRef.current) entradaRef.current.value = "";
  }

  function quitar(indice: number) {
    setFotos((v) => {
      const sale = v[indice];
      if (sale) URL.revokeObjectURL(sale.url);
      return v.filter((_, i) => i !== indice);
    });
  }

  async function leer() {
    setLeyendo(true);
    setAviso(null);
    try {
      const form = new FormData();
      fotos.forEach((f) => form.append("fotos", f.archivo));
      if (texto.trim()) form.append("texto", texto.trim());
      const res = await fetch("/api/v1/autoventa/carga-desde-fotos", { method: "POST", body: form });
      const json = (await res.json().catch(() => null)) as
        | { data: RespuestaDeLectura }
        | { error?: { message?: string } }
        | null;
      if (!res.ok || !json || !("data" in json)) {
        const msg = json && "error" in json ? json.error?.message : undefined;
        setAviso(msg ?? t("Não consegui ler as fotos."));
        return;
      }
      if (!json.data.leida) {
        setAviso(json.data.mensaje);
        return;
      }
      const b = json.data.borrador;
      setBorrador(b);
      setFormulario({
        nombre: b.nombre,
        codigo: codigoSugerido(b, sufijoAlAzar()),
        marca: b.marca,
        precio: b.precio,
        descripcion: b.descripcion,
      });
      setFicha({ ...rascunhoDaFicha(), ...b.ficha });
      setMoneda(b.moneda);
    } catch {
      setAviso(t("Não consegui ler as fotos."));
    } finally {
      setLeyendo(false);
    }
  }

  async function crear() {
    if (!formulario) return;
    if (formulario.nombre.trim().length < 2) {
      toast.error(t("Escreva o nome da unidade."));
      return;
    }
    const preco_cents = precoParaCentavos(formulario.precio);
    if (preco_cents === null) {
      toast.error(t("Preço inválido. Escreva assim: 5.499,00"));
      return;
    }
    const daFicha = fichaDoRascunho(ficha, t);
    if ("erro" in daFicha) {
      toast.error(daFicha.erro);
      return;
    }
    setCreando(true);
    try {
      const { data: creado } = await apiClient.post<{ data: { id: string } }>("/api/v1/products", {
        codigo: formulario.codigo.trim(),
        nome: formulario.nombre.trim(),
        ...(formulario.marca.trim() ? { marca: formulario.marca.trim() } : {}),
        ...(formulario.descripcion.trim() ? { descricao: formulario.descripcion.trim() } : {}),
        preco_cents,
        custo_cents: null,
        controla_estoque: false,
        quantidade: 0,
        vehiculo: daFicha.ficha,
        moeda: moneda,
      });
      // Las fotos van una por una y en orden: la primera queda de portada, que
      // es la que ve el catálogo web y la que el agente manda primero.
      let subidas = 0;
      for (const f of fotos) {
        const form = new FormData();
        form.append("file", f.archivo);
        const res = await fetch(`/api/v1/products/${creado.id}/fotos`, { method: "POST", body: form }).catch(
          () => null,
        );
        if (!res?.ok) break;
        subidas += 1;
      }
      if (subidas === fotos.length) {
        toast.success(t("Unidade criada com as fotos."));
      } else {
        toast.warning(
          t("Unidade criada, mas só {subidas} de {total} fotos subiram. Adicione o resto em Fotos.")
            .replace("{subidas}", String(subidas))
            .replace("{total}", String(fotos.length)),
        );
      }
      // El lote del grupo ya es unidad: sale de la lista. Si la marca falla, la
      // unidad igual quedó creada; el lote vuelve a aparecer y se descarta a mano.
      if (origen) {
        await apiClient
          .post("/api/v1/autoventa/stock-por-whatsapp/lotes", {
            destino: "cargada",
            mensajes: origen.fotos,
            producto_id: creado.id,
          })
          .catch(() => toast.warning(t("A unidade foi criada, mas o lote continua na lista do grupo. Descarte-o lá.")));
      }
      reiniciar();
      setRecarga((n) => n + 1);
      router.refresh();
    } catch (e) {
      showApiError(e);
    } finally {
      setCreando(false);
    }
  }

  const campo = "mt-1 h-9 w-full rounded-md border px-3";
  const muda = (chave: keyof Formulario) => (e: { target: { value: string } }) =>
    setFormulario((f) => (f ? { ...f, [chave]: e.target.value } : f));

  return (
    <section className="mb-6 rounded-lg border p-4 text-sm" data-testid="carga-desde-fotos">
      <h2 className="text-base font-semibold">{t("Carregar um veículo pelas fotos")}</h2>
      <p className="mt-1 text-muted-foreground">
        {t(
          "Suba as fotos que você recebeu da unidade (e, se quiser, o texto da mensagem). A IA propõe a ficha e você revisa antes de criar.",
        )}
      </p>

      {/* Fotos elegidas: también quedan a la vista durante la revisión. */}
      {fotos.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2" data-testid="carga-fotos-elegidas">
          {fotos.map((f, i) => (
            <li key={f.url} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:), sin optimizador */}
              <img src={f.url} alt={t("Foto {n}").replace("{n}", String(i + 1))} className="h-20 w-28 rounded-md border object-cover" />
              {!borrador ? (
                <button
                  type="button"
                  onClick={() => quitar(i)}
                  className="absolute right-1 top-1 rounded-full bg-background/90 px-1.5 text-xs font-semibold shadow-sm"
                  aria-label={t("Tirar a foto {n}").replace("{n}", String(i + 1))}
                >
                  ×
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {fotos.length === 0 && !borrador ? (
        <FotosDelGrupo recarga={recarga} cargando={bajando} onCargar={(l) => void cargarLote(l)} />
      ) : null}
      {origen && !borrador ? (
        <p className="mt-3 text-muted-foreground" data-testid="carga-fotos-origen">
          {t("Fotos trazidas do grupo do WhatsApp. Tire as que não forem deste veículo antes de ler.")}
        </p>
      ) : null}

      {!borrador ? (
        <div className="mt-3 space-y-3">
          <input
            ref={entradaRef}
            type="file"
            accept="image/jpeg,image/png"
            multiple
            className="hidden"
            data-testid="carga-fotos-entrada"
            onChange={(e) => agregar(e.target.files)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => entradaRef.current?.click()}
              disabled={leyendo || fotos.length >= FOTOS_POR_LECTURA}
              data-testid="carga-fotos-elegir"
            >
              {t(fotos.length === 0 ? "Escolher fotos" : "Adicionar fotos")}
            </Button>
          </div>
          {fotos.length > 0 ? (
            <>
              <label htmlFor="carga-fotos-texto" className="block font-medium">
                {t("Texto que veio com as fotos (opcional)")}
              </label>
              <textarea
                id="carga-fotos-texto"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                maxLength={TEXTO_MAXIMO}
                rows={3}
                placeholder={t("Ex.: Hilux SRV 2020, 80 mil km, U$S 30.000")}
                className="w-full rounded-md border px-3 py-2"
                data-testid="carga-fotos-texto"
              />
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void leer()} disabled={leyendo} data-testid="carga-fotos-leer">
                  {t(leyendo ? "Lendo as fotos…" : "Ler as fotos")}
                </Button>
                <Button variant="ghost" onClick={reiniciar} disabled={leyendo}>
                  {t("Cancelar")}
                </Button>
              </div>
            </>
          ) : null}
          {aviso ? (
            <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900" data-testid="carga-fotos-aviso">
              {aviso}
            </p>
          ) : null}
        </div>
      ) : null}

      {borrador && formulario ? (
        <div className="mt-4 space-y-3" data-testid="carga-fotos-borrador">
          <p className="rounded-md border bg-muted/40 p-3">
            {t("Confira cada campo antes de criar: a IA pode ler errado um número.")}
          </p>
          {borrador.variosVehiculos ? (
            <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900" data-testid="carga-fotos-varios">
              {t("As fotos parecem ser de mais de um veículo. A ficha abaixo é do que mais aparece; tire as fotos que não forem dele.")}
            </p>
          ) : null}
          {borrador.faltantes.length > 0 ? (
            <p className="text-amber-800" data-testid="carga-fotos-faltantes">
              {t("A IA não encontrou")}: {borrador.faltantes.map((c) => t(ROTULO_DEL_CAMPO[c])).join(", ")}.
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              {t("Nome")}
              <input value={formulario.nombre} onChange={muda("nombre")} maxLength={200} className={campo} data-testid="carga-nombre" />
            </label>
            <label className="block">
              {t("Código")}
              <input value={formulario.codigo} onChange={muda("codigo")} maxLength={60} className={campo} data-testid="carga-codigo" />
            </label>
            <label className="block">
              {t("Marca")}
              <input value={formulario.marca} onChange={muda("marca")} maxLength={80} className={campo} data-testid="carga-marca" />
            </label>
            <label className="block">
              {t("Preço")}
              <input
                value={formulario.precio}
                onChange={muda("precio")}
                inputMode="decimal"
                placeholder="25.500"
                className={campo}
                data-testid="carga-precio"
              />
            </label>
          </div>
          <label className="block">
            {t("Descrição")}
            <textarea
              value={formulario.descripcion}
              onChange={muda("descripcion")}
              maxLength={2000}
              rows={3}
              className="mt-1 w-full rounded-md border px-3 py-2"
              data-testid="carga-descripcion"
            />
          </label>
          <CamposDaFicha valor={ficha} aoMudar={setFicha} moeda={moneda} aoMudarMoeda={setMoneda} />

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void crear()} disabled={creando} data-testid="carga-crear">
              {t(creando ? "Criando…" : "Criar a unidade")}
            </Button>
            <Button variant="ghost" onClick={reiniciar} disabled={creando} data-testid="carga-descartar">
              {t("Descartar")}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
