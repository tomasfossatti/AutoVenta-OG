"use client";

/**
 * O formulário da ficha da agência (fork AutoVenta, F1). Uma seção por vez:
 * cada uma tem o seu Salvar e manda `{ seccion, datos }` para
 * `/api/v1/autoventa/ficha`, que valida com os mesmos esquemas de
 * `lib/autoventa/ficha.ts`. Listas se escrevem uma por linha.
 */
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/hooks/i18n/useT";
import {
  FORMATOS,
  MONEDAS,
  PARTES,
  QUE_VENDE,
  SECCIONES,
  type CampoFaltante,
  type Ficha,
  type MarcaDelSistema,
  type Parte,
  type Seccion,
} from "@/lib/autoventa/ficha";

export type NumeroDeWhatsapp = { id: string; etiqueta: string };

type Tipo = "texto" | "area" | "lista" | "numero" | "opcion" | "multi" | "color" | "numero_ia" | "correos" | "casilla";
type DefCampo = { clave: string; etiqueta: string; tipo: Tipo; ayuda?: string; opciones?: readonly string[] };

/** Rótulos em português (chave do dicionário); o espanhol está em `lib/i18n/autoventa-ficha.ts`. */
const SECCION_TITULO: Record<Seccion, string> = {
  marca: "Marca",
  negocio: "Negócio",
  canales: "Canais",
  contenido: "Conteúdo",
  pauta: "Pauta de anúncios",
};

const CAMPOS: Record<Seccion, DefCampo[]> = {
  marca: [
    { clave: "color_acento", etiqueta: "Cor de destaque", tipo: "color", ayuda: "Uma segunda cor da marca, no formato #rrggbb." },
    { clave: "color_fondo", etiqueta: "Cor de fundo do logo", tipo: "color", ayuda: "O que vai atrás do logo no catálogo web, no formato #rrggbb." },
    { clave: "tipografia_titulos", etiqueta: "Tipografia dos títulos", tipo: "texto" },
    { clave: "tipografia_texto", etiqueta: "Tipografia do texto", tipo: "texto" },
    { clave: "tono", etiqueta: "Tom de voz em uma frase", tipo: "area" },
    { clave: "palabras_si", etiqueta: "Palavras que vocês usam", tipo: "lista", ayuda: "Uma por linha." },
    { clave: "palabras_no", etiqueta: "Palavras que vocês não usam", tipo: "lista", ayuda: "Uma por linha." },
  ],
  negocio: [
    { clave: "zona_de_venta", etiqueta: "Zona de venda", tipo: "lista", ayuda: "Uma localidade por linha." },
    { clave: "direccion", etiqueta: "Endereço", tipo: "texto" },
    { clave: "horarios", etiqueta: "Horário de atendimento", tipo: "area" },
    { clave: "que_vende", etiqueta: "O que vende", tipo: "opcion", opciones: QUE_VENDE },
    { clave: "tipos_de_unidad", etiqueta: "Tipos de unidade", tipo: "lista", ayuda: "Por exemplo: picapes, SUVs, sedãs. Um por linha." },
    { clave: "rango_de_precios", etiqueta: "Faixa de preços", tipo: "texto", ayuda: "Orientativa, para o conteúdo. Os preços de verdade são os do estoque." },
    { clave: "financia", etiqueta: "Financiamos", tipo: "casilla" },
    { clave: "toma_usados", etiqueta: "Recebemos usados", tipo: "casilla" },
    { clave: "garantia_escrita", etiqueta: "Damos garantia por escrito", tipo: "casilla" },
  ],
  canales: [
    { clave: "instagram", etiqueta: "Usuário do Instagram", tipo: "texto" },
    { clave: "facebook", etiqueta: "Página do Facebook", tipo: "texto" },
    { clave: "whatsapp_ventas", etiqueta: "WhatsApp de vendas", tipo: "texto", ayuda: "Vai nas publicações do Marketplace, com código do país. Se ficar vazio, usamos o do catálogo web." },
    { clave: "sesion_whatsapp_ia", etiqueta: "WhatsApp que o atendente de IA atende", tipo: "numero_ia" },
    { clave: "derivacion_nombre", etiqueta: "Quem recebe as conversas passadas pela IA", tipo: "texto" },
    { clave: "derivacion_telefono", etiqueta: "Telefone dessa pessoa", tipo: "texto", ayuda: "Com código do país, por exemplo +5492991234567." },
    { clave: "derivacion_horario", etiqueta: "Horário dessa pessoa", tipo: "texto" },
  ],
  contenido: [
    { clave: "pilares", etiqueta: "Pilares de conteúdo", tipo: "lista", ayuda: "Um por linha." },
    { clave: "formatos", etiqueta: "Formatos permitidos", tipo: "multi", opciones: FORMATOS },
    { clave: "publicaciones_por_semana", etiqueta: "Publicações por semana", tipo: "numero" },
    { clave: "llamado_a_la_accion", etiqueta: "Chamada para ação principal", tipo: "texto" },
    { clave: "quien_aprueba", etiqueta: "Quem aprova as publicações", tipo: "texto" },
  ],
  pauta: [
    { clave: "moneda", etiqueta: "Moeda", tipo: "opcion", opciones: MONEDAS },
    { clave: "inversion_mensual", etiqueta: "Investimento mensal recomendado", tipo: "numero" },
    { clave: "costo_por_conversacion_max", etiqueta: "Custo máximo por conversa", tipo: "numero" },
    { clave: "frecuencia_max", etiqueta: "Frequência máxima", tipo: "numero" },
    { clave: "reporte_a", etiqueta: "Para quem vai o relatório", tipo: "correos", ayuda: "Um e-mail por linha." },
  ],
};

const OPCION_ETIQUETA: Record<string, string> = {
  "0km": "0 km",
  usados: "Usados",
  ambos: "0 km e usados",
  reel: "Reel",
  post: "Post",
  carrusel: "Carrossel",
  historia: "Story",
  ARS: "Pesos",
  USD: "Dólares",
};

const PARTE_ETIQUETA: Record<Parte, string> = {
  contenido: "Conteúdo",
  catalogo: "Catálogo web",
  agente: "Atendente de IA",
  pauta: "Pauta de anúncios",
};

function etiquetaDelFaltante(campo: CampoFaltante): string {
  if (campo === "marca_del_sistema.logo") return "Logo (em Marca)";
  if (campo === "marca_del_sistema.color") return "Cor principal (em Marca)";
  const [seccion, clave] = campo.split(".") as [Seccion, string];
  return CAMPOS[seccion]?.find((c) => c.clave === clave)?.etiqueta ?? campo;
}

/** O valor gravado → o texto que vai no campo. */
function aTexto(def: DefCampo, valor: unknown): string | string[] {
  if (def.tipo === "multi") return Array.isArray(valor) ? (valor as string[]) : [];
  if (def.tipo === "casilla") return valor === true ? "si" : "";
  if (Array.isArray(valor)) return valor.join("\n");
  return valor === undefined || valor === null ? "" : String(valor);
}

/** O texto do campo → o que vai para a API (a validação é do servidor). */
function aDato(def: DefCampo, texto: string | string[]): unknown {
  if (def.tipo === "multi") return texto;
  const s = texto as string;
  if (def.tipo === "casilla") return s === "si";
  if (def.tipo === "lista" || def.tipo === "correos") {
    return s.split("\n").map((x) => x.trim()).filter(Boolean);
  }
  return s;
}

export function FormularioDeLaFicha(props: {
  ficha: Ficha;
  marcaDelSistema: MarcaDelSistema;
  faltantes: Record<Parte, CampoFaltante[]>;
  numeros: NumeroDeWhatsapp[];
  puedeEditar: boolean;
}) {
  const t = useT();
  const { faltantes, marcaDelSistema, puedeEditar } = props;
  const faltanEnTotal = PARTES.reduce((n, p) => n + faltantes[p].length, 0);

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <section className="rounded-md border p-4" aria-label={t("O que falta completar")}>
        <h2 className="text-sm font-semibold">
          {faltanEnTotal === 0 ? t("A ficha está completa.") : t("O que falta completar")}
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {PARTES.map((parte) => (
            <li key={parte} className="text-sm">
              <span className="font-medium">{t(PARTE_ETIQUETA[parte])}: </span>
              {faltantes[parte].length === 0 ? (
                <span className="text-muted-foreground">{t("pronto")}</span>
              ) : (
                <span className="text-muted-foreground">
                  {faltantes[parte].map((c) => t(etiquetaDelFaltante(c))).join(", ")}
                </span>
              )}
            </li>
          ))}
        </ul>
        {!puedeEditar ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {t("Você pode ver a ficha. Para editá-la, peça a um gerente ou administrador.")}
          </p>
        ) : null}
      </section>

      <section className="flex items-center gap-4 rounded-md border p-4">
        {marcaDelSistema.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- logo do bucket público, mesmo uso da tela Marca
          <img src={marcaDelSistema.logoUrl} alt={t("Logo")} className="h-12 w-auto" />
        ) : (
          <span className="text-sm text-muted-foreground">{t("Sem logo")}</span>
        )}
        <span className="flex items-center gap-2 text-sm">
          <span
            className="inline-block h-5 w-5 rounded-md border"
            style={{ background: marcaDelSistema.colorPrincipal ?? "transparent" }}
          />
          {marcaDelSistema.colorPrincipal ?? t("Sem cor principal")}
        </span>
        <Link href="/app/settings/marca" className="ml-auto text-sm underline">
          {t("Mudar em Marca")}
        </Link>
      </section>

      {SECCIONES.map((seccion) => (
        <SeccionDeLaFicha
          key={seccion}
          seccion={seccion}
          valores={props.ficha[seccion] as Record<string, unknown>}
          numeros={props.numeros}
          puedeEditar={puedeEditar}
          faltan={PARTES.flatMap((p) => faltantes[p]).filter((c) => c.startsWith(`${seccion}.`))}
        />
      ))}
    </div>
  );
}

function SeccionDeLaFicha(props: {
  seccion: Seccion;
  valores: Record<string, unknown>;
  numeros: NumeroDeWhatsapp[];
  puedeEditar: boolean;
  faltan: CampoFaltante[];
}) {
  const t = useT();
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const defs = CAMPOS[props.seccion];
  const [textos, setTextos] = useState<Record<string, string | string[]>>(() =>
    Object.fromEntries(defs.map((d) => [d.clave, aTexto(d, props.valores[d.clave])])),
  );
  const [errorCampo, setErrorCampo] = useState<string | null>(null);
  const faltanUnicos = [...new Set(props.faltan)];

  function guardar() {
    const datos = Object.fromEntries(defs.map((d) => [d.clave, aDato(d, textos[d.clave] ?? "")]));
    empezar(async () => {
      const res = await fetch("/api/v1/autoventa/ficha", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seccion: props.seccion, datos }),
      });
      const cuerpo = (await res.json().catch(() => null)) as
        | { error?: { message?: string; details?: { campo?: string } } }
        | null;
      if (!res.ok) {
        setErrorCampo(cuerpo?.error?.details?.campo ?? null);
        toast.error(cuerpo?.error?.message ?? t("Não foi possível salvar a ficha da agência."));
        return;
      }
      setErrorCampo(null);
      toast.success(t("Seção salva."));
      router.refresh();
    });
  }

  return (
    <details className="rounded-md border p-4" open={faltanUnicos.length > 0}>
      <summary className="cursor-pointer text-sm font-semibold">
        {t(SECCION_TITULO[props.seccion])}
        <span className="ml-2 font-normal text-muted-foreground">
          {faltanUnicos.length === 0
            ? t("completa")
            : `${t("Falta completar")}: ${faltanUnicos.map((c) => t(etiquetaDelFaltante(c))).join(", ")}`}
        </span>
      </summary>

      <fieldset disabled={!props.puedeEditar || pendiente} className="mt-4 grid gap-4">
        {defs.map((d) => {
          const id = `ficha-${props.seccion}-${d.clave}`;
          const conError = errorCampo === `${props.seccion}.${d.clave}`;
          const valor = textos[d.clave] ?? "";
          const poner = (v: string | string[]) => setTextos((x) => ({ ...x, [d.clave]: v }));
          return (
            <div key={d.clave} className="grid gap-1.5">
              {d.tipo === "casilla" ? null : <Label htmlFor={id}>{t(d.etiqueta)}</Label>}
              {d.tipo === "casilla" ? (
                <label className="flex items-center gap-2 text-sm">
                  <input id={id} type="checkbox" checked={valor === "si"} onChange={(e) => poner(e.target.checked ? "si" : "")} />
                  {t(d.etiqueta)}
                </label>
              ) : d.tipo === "area" || d.tipo === "lista" || d.tipo === "correos" ? (
                <Textarea id={id} value={valor as string} onChange={(e) => poner(e.target.value)} rows={3} aria-invalid={conError} />
              ) : d.tipo === "opcion" ? (
                <select
                  id={id}
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                  value={valor as string}
                  onChange={(e) => poner(e.target.value)}
                  aria-invalid={conError}
                >
                  <option value="">{t("Sem definir")}</option>
                  {d.opciones?.map((o) => (
                    <option key={o} value={o}>
                      {t(OPCION_ETIQUETA[o] ?? o)}
                    </option>
                  ))}
                </select>
              ) : d.tipo === "numero_ia" ? (
                <select
                  id={id}
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                  value={valor as string}
                  onChange={(e) => poner(e.target.value)}
                  aria-invalid={conError}
                >
                  <option value="">{props.numeros.length ? t("Sem definir") : t("Nenhum WhatsApp conectado")}</option>
                  {props.numeros.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.etiqueta}
                    </option>
                  ))}
                </select>
              ) : d.tipo === "multi" ? (
                <div id={id} className="flex flex-wrap gap-3">
                  {d.opciones?.map((o) => {
                    const marcados = valor as string[];
                    return (
                      <label key={o} className="flex items-center gap-1.5 text-sm">
                        <input
                          type="checkbox"
                          checked={marcados.includes(o)}
                          onChange={(e) =>
                            poner(e.target.checked ? [...marcados, o] : marcados.filter((x) => x !== o))
                          }
                        />
                        {t(OPCION_ETIQUETA[o] ?? o)}
                      </label>
                    );
                  })}
                </div>
              ) : (
                <Input
                  id={id}
                  value={valor as string}
                  onChange={(e) => poner(e.target.value)}
                  inputMode={d.tipo === "numero" ? "decimal" : undefined}
                  placeholder={d.tipo === "color" ? "#3874f9" : undefined}
                  aria-invalid={conError}
                />
              )}
              {d.ayuda ? <p className="text-xs text-muted-foreground">{t(d.ayuda)}</p> : null}
            </div>
          );
        })}
        {props.puedeEditar ? (
          <div>
            <Button type="button" onClick={guardar} disabled={pendiente}>
              {pendiente ? t("Salvando…") : t("Salvar")}
            </Button>
          </div>
        ) : null}
      </fieldset>
    </details>
  );
}
