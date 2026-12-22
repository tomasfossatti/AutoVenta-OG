"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { EditorDeMarca } from "@/components/autoventa/EditorDeMarca";
import { useT } from "@/hooks/i18n/useT";
import type { MarcaParaEditar } from "@/lib/autoventa/marca";

export function AspectoDelCatalogo({ inicial }: { inicial: MarcaParaEditar }) {
  const t = useT();
  const router = useRouter();
  return (
    <EditorDeMarca
      inicial={inicial}
      textoDeGuardar={t("Salvar")}
      alGuardar={() => {
        toast.success(t("Pronto, a marca ficou salva."));
        router.refresh();
      }}
    />
  );
}
