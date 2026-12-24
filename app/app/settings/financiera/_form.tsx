"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { EstadoDeFinanciera } from "@/lib/autoventa/financiera";

const problemas = (t: (texto: string) => string): Record<NonNullable<EstadoDeFinanciera["ultimo_error"]>, string> => ({
  sesion_vencida: t("A Decreditos não aceitou o acesso. Confira o usuário e a senha."),
  sin_respuesta: t("A Decreditos não respondeu a tempo."),
  formato_distinto: t("A Decreditos respondeu de um jeito diferente do esperado. Avise a AutoVenta."),
  falta_captura: t("A conexão com a Decreditos ainda não está completa. Avise a AutoVenta."),
  error_de_la_financiera: t("A Decreditos respondeu com um erro."),
  credenciales_ilegibles: t("As credenciais guardadas não podem mais ser lidas. Carregue de novo."),
});

const dataHora = (iso: string) => new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });

export function FormularioDeFinanciera({ inicial }: { inicial: EstadoDeFinanciera }) {
  const t = useT();
  const [estado, setEstado] = useState(inicial);
  const [activa, setActiva] = useState(inicial.activa);
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const pedir = async (hacer: () => Promise<{ data: EstadoDeFinanciera }>, exito: string) => {
    setOcupado(true);
    try {
      const { data } = await hacer();
      setEstado(data);
      setActiva(data.activa);
      setUsuario("");
      setClave("");
      toast.success(exito);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("Não foi possível salvar a conexão com a financeira."));
    } finally {
      setOcupado(false);
    }
  };

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    const credenciales = usuario || clave ? { usuario, clave } : {};
    void pedir(() => apiClient.put("/api/v1/autoventa/financiera", { activa, ...credenciales }), t("Conexão salva"));
  };
  const borrar = () => {
    if (!window.confirm(t("Apagar o usuário e a senha? O assistente deixa de cotar parcelas."))) return;
    void pedir(() => apiClient.delete("/api/v1/autoventa/financiera"), t("Credenciais apagadas"));
  };

  return (
    <form onSubmit={guardar} className="flex max-w-xl flex-col gap-4" autoComplete="off" data-testid="financiera-form">
      {!estado.habilitada && (
        <p className="rounded-md border p-3 text-sm" data-testid="financiera-sin-permiso">
          {t("Falta a autorização da Decreditos para o sistema consultar. Você já pode carregar o usuário; as cotações começam quando a autorização chegar.")}
        </p>
      )}
      <p className="text-sm" data-testid="financiera-estado">
        {estado.cargada
          ? `${t("Credenciais carregadas em")} ${estado.actualizada_en ? dataHora(estado.actualizada_en) : ""}`
          : t("Ainda não há credenciais carregadas.")}
      </p>
      {estado.ultimo_error && (
        <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">
          {problemas(t)[estado.ultimo_error]} {estado.ultimo_error_en && `(${dataHora(estado.ultimo_error_en)})`}
        </p>
      )}
      <div className="flex flex-col gap-1">
        <Label htmlFor="financiera-usuario">{t("Usuário da Decreditos")}</Label>
        <Input id="financiera-usuario" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="off" disabled={ocupado} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="financiera-clave">{t("Senha")}</Label>
        <Input
          id="financiera-clave"
          type="password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          autoComplete="new-password"
          disabled={ocupado}
        />
        <p className="text-xs text-muted-foreground">
          {t("São guardados cifrados e não voltam a aparecer. Para trocar, escreva os dois de novo.")}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Switch id="financiera-activa" checked={activa} onCheckedChange={setActiva} disabled={ocupado} />
        <Label htmlFor="financiera-activa">{t("O assistente pode cotar parcelas")}</Label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={ocupado}>
          {t("Salvar")}
        </Button>
        {estado.cargada && (
          <Button type="button" variant="outline" onClick={borrar} disabled={ocupado}>
            {t("Apagar credenciais")}
          </Button>
        )}
      </div>
    </form>
  );
}
