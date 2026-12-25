"use client";

/** La llave de la agencia para publicar en Instagram lo aprobado (fork AutoVenta, F4). Solo administradores. */
import { useId } from "react";
import { toast } from "sonner";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useConfigurarPublicacion, type ConfigDePublicacion, type SemanaDeContenido } from "@/hooks/autoventa/useContenido";
import { useT } from "@/hooks/i18n/useT";

export function PublicarEnInstagram({ config }: { config: SemanaDeContenido["publicacion"] }) {
  const t = useT();
  const id = useId();
  const guardar = useConfigurarPublicacion();
  const { cuentas, publicar, borradores } = config;
  const conectada = cuentas.some((c) => c.id === config.cuenta);
  const cuenta = conectada ? config.cuenta : (cuentas[0]?.id ?? null);

  const cambiar = (e: Partial<ConfigDePublicacion>, aviso: string) =>
    guardar.mutate(
      { publicar, borradores, cuenta, ...e },
      { onSuccess: () => toast.success(aviso), onError: (err) => toast.error(err.message) },
    );

  return (
    <section className="flex flex-col gap-4 rounded-md border p-4 text-sm" aria-label={t("Publicar no Instagram")}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label htmlFor={`${id}-publicar`}>{t("Publicar no Instagram o que for aprovado")}</Label>
          <p className="mt-1 text-muted-foreground">
            {cuentas.length === 0
              ? t("Primeiro conecte o Instagram da agência em Conexões.")
              : publicar
                ? t("O que você aprovar sai sozinho na data indicada. Se desligar, o que está programado é cancelado.")
                : t("Desligado: nada sai sozinho. Ao ligar, também entram na fila as já aprovadas com imagem e data futura.")}
          </p>
        </div>
        <Switch
          id={`${id}-publicar`}
          checked={publicar}
          disabled={guardar.isPending || (!publicar && cuentas.length === 0)}
          onCheckedChange={(v) => cambiar({ publicar: v }, v ? t("Publicação ligada.") : t("Publicação desligada."))}
        />
      </div>

      {publicar && !conectada ? (
        <p className="text-destructive" role="alert">
          {t("A conta escolhida não está conectada: nada vai sair até você reconectá-la.")}
        </p>
      ) : null}

      {cuentas.length > 1 ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-cuenta`}>{t("Conta")}</Label>
          <select
            id={`${id}-cuenta`}
            className="min-h-11 rounded-md border bg-background px-3"
            value={cuenta ?? ""}
            disabled={guardar.isPending}
            onChange={(e) => cambiar({ cuenta: e.target.value }, t("Conta salva."))}
          >
            {cuentas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
      ) : cuentas[0] ? (
        <p className="text-muted-foreground">
          {t("Conta")}: {cuentas[0].nombre}
        </p>
      ) : null}

      <div className="flex items-start justify-between gap-4 border-t pt-4">
        <div>
          <Label htmlFor={`${id}-borradores`}>{t("Criar um post e uma story para cada unidade nova")}</Label>
          <p className="mt-1 text-muted-foreground">
            {t("Ficam em rascunho, com a foto, os dados e a marca da agência. Até 10 unidades por dia.")}
          </p>
        </div>
        <Switch
          id={`${id}-borradores`}
          checked={borradores}
          disabled={guardar.isPending}
          onCheckedChange={(v) => cambiar({ borradores: v }, t("Preferência salva."))}
        />
      </div>
    </section>
  );
}
