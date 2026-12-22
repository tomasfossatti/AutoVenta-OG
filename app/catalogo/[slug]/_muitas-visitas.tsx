import { idiomaDoVisitante } from "@/lib/i18n/idiomaAnonimo";
import { traduzir } from "@/lib/i18n/dicionario";

/**
 * O que vê quem passou do teto de visitas. A página não consegue responder 429
 * (é um Server Component), então responde curto e sem ir ao banco.
 */
export async function MuitasVisitas() {
  const idioma = await idiomaDoVisitante(null);
  const t = (texto: string) => traduzir(texto, idioma);
  return (
    <main className="mx-auto max-w-md px-6 py-16 text-center">
      <p className="text-muted-foreground">{t("Muitas visitas seguidas. Espere um minuto e tente de novo.")}</p>
    </main>
  );
}
