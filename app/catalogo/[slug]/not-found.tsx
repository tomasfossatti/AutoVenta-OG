import { traduzir } from "@/lib/i18n/dicionario";
import { idiomaDoVisitante } from "@/lib/i18n/idiomaAnonimo";

/**
 * O 404 do catálogo web. Quem chega aqui é um comprador com um link velho ou de
 * uma agência que despublicou, não alguém da equipe: o 404 geral do app manda
 * "voltar para a Inbox", que essa pessoa não tem. Também não diz se a agência
 * existe (a mesma resposta para todos os casos, ver `catalogoPublicoDoSlug`).
 */
export default async function CatalogoNaoEncontrado() {
  const idioma = await idiomaDoVisitante(null);
  const t = (texto: string) => traduzir(texto, idioma);
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-6">
      <div className="max-w-md rounded-lg border bg-background p-8 text-center">
        <h1 className="text-xl font-semibold">{t("Este catálogo não está disponível.")}</h1>
        <p className="mt-2 text-muted-foreground">
          {t("O link pode estar desatualizado, ou a unidade já foi vendida. Peça o link novo a quem o enviou.")}
        </p>
      </div>
    </main>
  );
}
