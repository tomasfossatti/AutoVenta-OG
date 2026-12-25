"use client";

/** Registra que la publicación ya se borró de Facebook. Borrarla allá lo hace la persona. */
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useDarDeBaja } from "@/hooks/autoventa/useMarketplace";
import { useT } from "@/hooks/i18n/useT";

export function DarDeBaja({ id, updatedAt, titulo }: { id: string; updatedAt: string; titulo: string }) {
  const t = useT();
  const baja = useDarDeBaja();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={baja.isPending}>
          {t("Já a removi do Facebook")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("Confirme só se a publicação já não está no Facebook. O AutoVenta não a remove de lá.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("Cancelar")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() =>
              baja.mutate(
                { id, updated_at: updatedAt },
                { onSuccess: () => toast.success(t("Remoção registrada.")), onError: (e) => toast.error(e.message) },
              )
            }
          >
            {t("Sim, já a removi")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
