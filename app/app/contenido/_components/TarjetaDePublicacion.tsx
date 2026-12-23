"use client";

/** Una publicación: leer, copiar, editar, pedir otra versión, aprobar o descartar (fork AutoVenta, F3). */
import { useId, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  useCambiarEstado,
  useCancelarEnvio,
  useCrearPieza,
  useEditarPublicacion,
  useOtraVersion,
  type Publicacion,
} from "@/hooks/autoventa/useContenido";
import { useT } from "@/hooks/i18n/useT";
import { sumarDias, type EstadoDePublicacion, type Problema } from "@/lib/autoventa/contenido/reglas";
import { llevaPieza, type Traba } from "@/lib/autoventa/piezas/reglas";
import { copyToClipboard } from "@/lib/clipboard";
import { diaNoFuso, horaNoFuso, instanteDaHoraMarcada } from "@/lib/operacao/regras";

const FORMATO = { reel: "Reel", post: "Post", carrusel: "Carrossel", historia: "Story" } as const;
const ESTADO: Record<EstadoDePublicacion, { rotulo: string; variante: "neutral" | "success" | "info" }> = {
  borrador: { rotulo: "Rascunho", variante: "neutral" },
  aprobada: { rotulo: "Aprovada", variante: "success" },
  programada: { rotulo: "Programada", variante: "info" },
  publicada: { rotulo: "Publicada", variante: "info" },
  descartada: { rotulo: "Descartada", variante: "neutral" },
};
const AVISO: Record<Problema["tipo"], string> = {
  palabra: "Usa uma palavra que a agência não quer",
  importe: "Traz um valor que não é o preço da unidade",
  kilometros: "Traz uma quilometragem que não é a da unidade",
  porcentaje: "Traz uma porcentagem para conferir",
  estado: "Afirma algo da unidade que é preciso confirmar",
  promesa: "Promete algo que não se pode garantir",
};

/** Por qué lo aprobado no va a salir solo en Instagram. */
const TRABA: Record<Exclude<Traba, "apagada">, string> = {
  sin_archivo: "Não tem imagem: esta você publica à mão.",
  por_completar: "O texto ainda tem um [completar]: edite-o para que possa sair.",
  fecha_pasada: "A data já passou: mude-a para que possa sair.",
};

type Props = { publicacion: Publicacion; semana: string; huso: string; puedeEditar: boolean; puedeAprobar: boolean };

export function TarjetaDePublicacion({ publicacion: p, semana, huso, puedeEditar, puedeAprobar }: Props) {
  const t = useT();
  const [abierta, setAbierta] = useState(false);
  const [modo, setModo] = useState<"ver" | "editar" | "otra">("ver");
  const cambiar = useCambiarEstado();
  const pieza = useCrearPieza();
  const cancelar = useCancelarEnvio();
  const cuerpoId = useId();

  const cuando = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: huso,
  }).format(new Date(p.prevista_para));
  const editable = puedeEditar && (p.estado === "borrador" || p.estado === "aprobada");

  const copiar = async (texto: string, aviso: string) => {
    if (await copyToClipboard(texto)) toast.success(aviso);
    else toast.error(t("Não foi possível copiar. Selecione o texto e copie à mão."));
  };
  const crearPieza = () =>
    pieza.mutate(
      { id: p.id, updated_at: p.updated_at },
      { onSuccess: () => toast.success(t("Imagem pronta.")), onError: (e) => toast.error(e.message) },
    );
  const pasarA = (estado: "aprobada" | "descartada" | "borrador", aviso: string) =>
    cambiar.mutate(
      { id: p.id, updated_at: p.updated_at, estado },
      { onSuccess: () => toast.success(aviso), onError: (e) => toast.error(e.message) },
    );

  return (
    <article className="rounded-md border" data-estado={p.estado}>
      <button
        type="button"
        className="flex w-full flex-col gap-2 p-4 text-left"
        aria-expanded={abierta}
        aria-controls={cuerpoId}
        onClick={() => setAbierta((v) => !v)}
      >
        <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="first-letter:uppercase">{cuando}</span>
          <span aria-hidden>·</span>
          <span>{t(FORMATO[p.formato])}</span>
          <Badge variant={ESTADO[p.estado].variante}>{t(ESTADO[p.estado].rotulo)}</Badge>
          {p.avisos.length > 0 && p.estado !== "descartada" ? <Badge variant="warning">{t("Para conferir")}</Badge> : null}
        </span>
        <span className={p.estado === "descartada" ? "text-muted-foreground line-through" : "font-medium"}>{p.gancho}</span>
      </button>

      {abierta ? (
        <div id={cuerpoId} className="flex flex-col gap-4 border-t p-4 text-sm">
          {p.avisos.length > 0 ? (
            <ul className="rounded-md bg-warning-bg p-3 text-warning-fg">
              {p.avisos.map((a, i) => (
                <li key={i}>
                  {t(AVISO[a.tipo])}: «{a.detalle}»
                </li>
              ))}
            </ul>
          ) : null}

          {p.envio_error && p.estado === "borrador" ? (
            <p className="rounded-md border border-destructive/40 p-3 text-destructive">
              {t("Não saiu no Instagram.")} {t(p.envio_error)}
              {p.envio_detalle ? <span className="mt-1 block break-words text-xs">{p.envio_detalle}</span> : null}
            </p>
          ) : null}
          {p.estado === "aprobada" && p.traba !== "apagada" ? (
            <p className="rounded-md border p-3">{p.traba ? t(TRABA[p.traba]) : t("Vai para a fila do Instagram em um ou dois minutos.")}</p>
          ) : null}
          {p.estado === "programada" ? (
            <div className="flex flex-col items-start gap-3 rounded-md border p-3">
              <p>{t("Sai sozinha no Instagram na data indicada.")}</p>
              {puedeEditar ? (
                <Button
                  className="min-h-11"
                  variant="outline"
                  disabled={cancelar.isPending}
                  onClick={() =>
                    cancelar.mutate(p.id, {
                      onSuccess: () => toast.success(t("Envio cancelado. Voltou para rascunho.")),
                      onError: (e) => toast.error(e.message),
                    })
                  }
                >
                  {t("Cancelar o envio")}
                </Button>
              ) : null}
            </div>
          ) : null}
          {p.estado === "publicada" && p.publicada_url ? (
            <a className="inline-flex min-h-11 items-center self-start underline" href={p.publicada_url} target="_blank" rel="noreferrer">
              {t("Ver no Instagram")}
            </a>
          ) : null}

          {p.imagen ? (
            <figure className="flex flex-col items-start gap-3">
              {/* Link firmado del Storage, que cambia en cada lectura: el optimizador de Next no suma nada. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.imagen}
                alt={p.unidad ? `${t("Imagem de")} ${p.unidad}` : t("Imagem da publicação")}
                width={1080}
                height={p.formato === "historia" ? 1920 : 1350}
                className="h-auto w-full max-w-64 rounded-md border"
              />
              <a className="inline-flex min-h-11 items-center underline" href={p.imagen} target="_blank" rel="noreferrer">
                {t("Abrir a imagem")}
              </a>
            </figure>
          ) : null}
          {editable && modo === "ver" && llevaPieza(p.formato) && p.unidad ? (
            <Button type="button" className="min-h-11 self-start" variant="outline" disabled={pieza.isPending} onClick={crearPieza}>
              {pieza.isPending ? t("Criando a imagem…") : p.tiene_pieza ? t("Trocar o desenho") : t("Criar a imagem")}
            </Button>
          ) : null}

          {modo === "editar" ? (
            <Edicion publicacion={p} semana={semana} huso={huso} cerrar={() => setModo("ver")} />
          ) : (
            <>
              <Bloque titulo={t("Tema")} texto={p.unidad ? `${p.pilar}\n${p.unidad}` : p.pilar} />
              {p.tiene_pieza ? null : (
                <>
              <Bloque titulo={t("Roteiro")} texto={p.guion} />
              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                onClick={() => void copiar(`${p.gancho}\n\n${p.guion}`, t("Roteiro copiado."))}
              >
                {t("Copiar roteiro")}
              </Button>
                </>
              )}
              <Bloque titulo={t("Copy")} texto={p.copy} />
              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                onClick={() => void copiar(p.copy, t("Legenda copiada."))}
              >
                {t("Copiar legenda")}
              </Button>
              {p.tiene_pieza ? null : (
                <>
                  <Bloque titulo={t("Plano de câmera")} texto={p.grabacion.plano} />
                  <Bloque titulo={t("Lugar")} texto={p.grabacion.lugar} />
                  <Bloque titulo={t("O que mostrar")} texto={p.grabacion.que_mostrar} />
                </>
              )}
            </>
          )}

          {modo === "otra" ? <OtraVersion publicacion={p} cerrar={() => setModo("ver")} /> : null}

          {editable && modo === "ver" ? (
            <div className="flex flex-wrap gap-2 border-t pt-4">
              {puedeAprobar && p.estado === "borrador" ? (
                <Button
                  className="min-h-11"
                  disabled={cambiar.isPending}
                  onClick={() => pasarA("aprobada", t("Publicação aprovada."))}
                >
                  {t("Aprovar")}
                </Button>
              ) : null}
              <Button className="min-h-11" variant="outline" onClick={() => setModo("otra")}>
                {t("Pedir outra versão")}
              </Button>
              <Button className="min-h-11" variant="outline" onClick={() => setModo("editar")}>
                {t("Editar")}
              </Button>
              <Button
                className="min-h-11"
                variant="ghost"
                disabled={cambiar.isPending}
                onClick={() => pasarA("descartada", t("Publicação descartada."))}
              >
                {t("Descartar")}
              </Button>
              {p.estado === "aprobada" ? (
                <p className="w-full text-muted-foreground">{t("Se você mudar algo, ela volta para rascunho.")}</p>
              ) : !puedeAprobar ? (
                <p className="w-full text-muted-foreground">{t("Quem aprova é um administrador.")}</p>
              ) : null}
            </div>
          ) : null}
          {puedeEditar && p.estado === "descartada" ? (
            <Button
              className="min-h-11 self-start"
              variant="outline"
              disabled={cambiar.isPending}
              onClick={() => pasarA("borrador", t("Publicação recuperada."))}
            >
              {t("Recuperar")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function Bloque({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <section>
      <h3 className="text-xs font-semibold text-muted-foreground">{titulo}</h3>
      <p className="mt-1 whitespace-pre-line">{texto}</p>
    </section>
  );
}

function OtraVersion({ publicacion: p, cerrar }: { publicacion: Publicacion; cerrar: () => void }) {
  const t = useT();
  const id = useId();
  const otra = useOtraVersion();
  const [comentario, setComentario] = useState("");
  return (
    <form
      className="flex flex-col gap-3 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        otra.mutate(
          { id: p.id, updated_at: p.updated_at, comentario },
          {
            onSuccess: () => {
              toast.success(t("Versão nova pronta."));
              cerrar();
            },
            onError: (err) => toast.error(err.message),
          },
        );
      }}
    >
      <Label htmlFor={id}>{t("O que você quer mudar?")}</Label>
      <Textarea
        id={id}
        value={comentario}
        maxLength={600}
        rows={3}
        disabled={otra.isPending}
        placeholder={t("Por exemplo: mais curto e começando com uma pergunta.")}
        onChange={(e) => setComentario(e.target.value)}
      />
      <div className="flex gap-2">
        <Button type="submit" className="min-h-11" disabled={otra.isPending || comentario.trim().length < 3}>
          {otra.isPending ? t("Escrevendo…") : t("Pedir")}
        </Button>
        <Button type="button" className="min-h-11" variant="ghost" disabled={otra.isPending} onClick={cerrar}>
          {t("Cancelar")}
        </Button>
      </div>
    </form>
  );
}

function Edicion({
  publicacion: p,
  semana,
  huso,
  cerrar,
}: {
  publicacion: Publicacion;
  semana: string;
  huso: string;
  cerrar: () => void;
}) {
  const t = useT();
  const id = useId();
  const editar = useEditarPublicacion();
  const instante = new Date(p.prevista_para);
  const [f, setF] = useState({
    gancho: p.gancho,
    guion: p.guion,
    copy: p.copy,
    plano: p.grabacion.plano,
    lugar: p.grabacion.lugar,
    que_mostrar: p.grabacion.que_mostrar,
    dia: diaNoFuso(instante, huso),
    hora: String(horaNoFuso(instante, huso)),
  });
  const poner = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [k]: e.target.value }));
  const areas = [
    { k: "gancho", rotulo: "Gancho", max: 300, filas: 2 },
    { k: "guion", rotulo: "Roteiro", max: 5000, filas: 8 },
    { k: "copy", rotulo: "Copy", max: 2200, filas: 5 },
    { k: "plano", rotulo: "Plano de câmera", max: 600, filas: 2 },
    { k: "lugar", rotulo: "Lugar", max: 300, filas: 1 },
    { k: "que_mostrar", rotulo: "O que mostrar", max: 800, filas: 3 },
  ] as const;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        editar.mutate(
          {
            id: p.id,
            updated_at: p.updated_at,
            textos: {
              gancho: f.gancho,
              guion: f.guion,
              copy: f.copy,
              grabacion: { plano: f.plano, lugar: f.lugar, que_mostrar: f.que_mostrar },
              prevista_para: instanteDaHoraMarcada(f.dia, Number(f.hora), huso).toISOString(),
            },
          },
          {
            onSuccess: () => {
              toast.success(t("Publicação salva."));
              cerrar();
            },
            onError: (err) => toast.error(err.message),
          },
        );
      }}
    >
      <div className="flex gap-3">
        <div className="flex flex-1 flex-col gap-1">
          <Label htmlFor={`${id}-dia`}>{t("Dia")}</Label>
          <Input
            id={`${id}-dia`}
            type="date"
            required
            min={semana}
            max={sumarDias(semana, 6)}
            value={f.dia}
            onChange={poner("dia")}
          />
        </div>
        <div className="flex w-24 flex-col gap-1">
          <Label htmlFor={`${id}-hora`}>{t("Hora")}</Label>
          <Input id={`${id}-hora`} type="number" required min={0} max={23} step={1} value={f.hora} onChange={poner("hora")} />
        </div>
      </div>
      {areas.filter((a) => !p.tiene_pieza || a.k === "gancho" || a.k === "copy").map((a) => (
        <div key={a.k} className="flex flex-col gap-1">
          <Label htmlFor={`${id}-${a.k}`}>{t(a.rotulo)}</Label>
          <Textarea id={`${id}-${a.k}`} required maxLength={a.max} rows={a.filas} value={f[a.k]} onChange={poner(a.k)} />
        </div>
      ))}
      <div className="flex gap-2">
        <Button type="submit" className="min-h-11" disabled={editar.isPending}>
          {editar.isPending ? t("Salvando…") : t("Salvar")}
        </Button>
        <Button type="button" className="min-h-11" variant="ghost" disabled={editar.isPending} onClick={cerrar}>
          {t("Cancelar")}
        </Button>
      </div>
    </form>
  );
}
