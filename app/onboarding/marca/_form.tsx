"use client";

import { marcarMarca } from "@/app/actions/onboarding/marcarMarca";
import { EditorDeMarca } from "@/components/autoventa/EditorDeMarca";
import { useT } from "@/hooks/i18n/useT";
import type { MarcaParaEditar } from "@/lib/autoventa/marca";

export function MarcaEnElAlta({ inicial }: { inicial: MarcaParaEditar }) {
  const t = useT();
  return (
    <EditorDeMarca
      inicial={inicial}
      textoDeGuardar={t("Salvar e continuar")}
      alGuardar={() => marcarMarca(false)}
      alSaltear={() => marcarMarca(true)}
    />
  );
}
