/**
 * O SUBDOMÍNIO DO CATÁLOGO WEB — fork AutoVenta.
 *
 * Com `AUTOVENTA_CATALOGO_DOMINIO=autoventacrm.com`, o catálogo da agência
 * `abba-group-cars` atende em `https://abba-group-cars.autoventacrm.com`: o nome
 * da agência vem primeiro e o caminho some. Sem a variável nada muda, e o
 * endereço segue sendo `/catalogo/<slug>` no domínio do app.
 *
 * Parte pura: o proxy, as páginas, a tarjeta e a rota que autoriza o certificado
 * leem a mesma regra daqui. O host é entrada do visitante, mas só escolhe QUAL
 * catálogo público abrir; quem decide se ele existe é `catalogoPublicoDoSlug`.
 */
import { caminhoDoCatalogo, FORMA_DO_SLUG } from "./catalogo-web";

/**
 * Nomes que nunca são de agência: já têm dono (o app, o correio, o painel) ou
 * poderiam passar por página oficial do sistema. A agência com um destes slugs
 * continua no endereço com caminho.
 */
const RESERVADOS: ReadonlySet<string> = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "autoventa",
  "blog",
  "catalogo",
  "ftp",
  "login",
  "mail",
  "smtp",
  "soporte",
  "status",
  "supabase",
  "webmail",
  "www",
]);

const FORMA_DO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizar(dominio: string | undefined): string {
  return (dominio ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
}

/** Um rótulo de DNS não termina em hífen, e `slugify` não garante isso. */
function serveDeSubdominio(slug: string): boolean {
  return FORMA_DO_SLUG.test(slug) && !slug.endsWith("-") && !RESERVADOS.has(slug);
}

export interface OndeAtende {
  /** `AUTOVENTA_CATALOGO_DOMINIO`; vazio ou ausente desliga os subdomínios. */
  dominio: string | undefined;
  /** `NEXT_PUBLIC_APP_URL`: dá o protocolo e a porta, e o host do app nunca é de agência. */
  appUrl: string;
}

/** O slug da agência em `<slug>.<dominio>`, com ou sem porta. Qualquer outro host: `null`. */
export function slugDoHost(host: string | null | undefined, { dominio, appUrl }: OndeAtende): string | null {
  const base = normalizar(dominio);
  if (!base || !host) return null;
  const nome = host.trim().toLowerCase().replace(/:\d+$/, "");
  if (!nome.endsWith(`.${base}`) || nome === new URL(appUrl).hostname) return null;
  const slug = nome.slice(0, -(base.length + 1));
  return serveDeSubdominio(slug) ? slug : null;
}

/** O endereço completo do catálogo ou de uma unidade. */
export function enderecoDoCatalogo(slug: string, { dominio, appUrl }: OndeAtende, productId?: string): string {
  const { protocol, port } = new URL(appUrl);
  const host = `${slug}.${normalizar(dominio)}`;
  if (slugDoHost(host, { dominio, appUrl }) !== slug) {
    return new URL(caminhoDoCatalogo(slug, productId), appUrl).toString();
  }
  return `${protocol}//${host}${port ? `:${port}` : ""}/${productId ?? ""}`;
}

/**
 * Para onde o proxy leva um pedido feito no subdomínio de uma agência, ou `null`
 * se o host não é de agência. Ali só existem a lista (`/`) e a ficha (`/<id>`);
 * o caminho antigo colado depois do nome novo também abre. O resto do app (login,
 * painel, API) não atende nesse host: vai para um caminho sem unidade, que
 * responde o 404 do catálogo.
 */
export function caminhoInterno(host: string | null, pathname: string, onde: OndeAtende): string | null {
  const slug = slugDoHost(host, onde);
  if (!slug) return null;
  const lista = caminhoDoCatalogo(slug);
  const resto = pathname === lista || pathname.startsWith(`${lista}/`) ? pathname.slice(lista.length) : pathname;
  const id = resto.replace(/^\//, "");
  if (id === "") return lista;
  return caminhoDoCatalogo(slug, FORMA_DO_ID.test(id) ? id : "nao-encontrado");
}
