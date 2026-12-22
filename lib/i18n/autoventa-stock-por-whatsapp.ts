/**
 * Os textos do grupo de WhatsApp do estoque — fork AutoVenta, etapa 3 do stock
 * por fotos: a parte da tarjeta de carga que mostra os lotes do grupo e as
 * rotas `app/api/v1/autoventa/stock-por-whatsapp`.
 *
 * A chave é o português, como no resto do dicionário; o espanhol é o
 * rioplatense, com voseo, porque estas frases só existem no fork.
 */
export const TEXTOS_AUTOVENTA_STOCK_POR_WHATSAPP = {
  // ─── A tarjeta ─────────────────────────────────────────────────────────────
  "Recebe o estoque num grupo de WhatsApp? Quem administra a conta liga o grupo em Conexões (botão Grupos do número) e você o escolhe aqui: as fotos que chegarem aparecem prontas para carregar.": {
    es: "¿Te mandan el stock por un grupo de WhatsApp? Quien administra la cuenta vincula el grupo en Conexiones (botón Grupos del número) y vos lo elegís acá: las fotos que lleguen aparecen listas para cargar.",
  },
  "Grupo onde chega o estoque": { es: "Grupo donde llega el stock" },
  "Usar este grupo": { es: "Usar este grupo" },
  "Só aparecem os grupos ligados em Conexões. As fotos desse grupo ficam prontas para carregar aqui.": {
    es: "Solo aparecen los grupos vinculados en Conexiones. Las fotos de ese grupo quedan listas para cargar acá.",
  },
  "Fotos do grupo": { es: "Fotos del grupo" },
  "Trocar o grupo": { es: "Cambiar el grupo" },
  "Este grupo foi desligado em Conexões e as fotos novas não chegam. Peça a quem administra a conta para ligá-lo de novo.": {
    es: "Este grupo se desvinculó en Conexiones y las fotos nuevas no llegan. Pedile a quien administra la cuenta que lo vuelva a vincular.",
  },
  "Nenhuma foto nova no grupo. Quando mandarem fotos de um veículo, elas aparecem aqui.": {
    es: "No hay fotos nuevas en el grupo. Cuando manden fotos de un auto, aparecen acá.",
  },
  "Deste número": { es: "Desde este número" },
  "{n} fotos": { es: "{n} fotos" },
  "1 foto": { es: "1 foto" },
  "Chegando…": { es: "Llegando…" },
  "1 foto ainda está chegando do WhatsApp.": { es: "1 foto todavía está llegando del WhatsApp." },
  "{n} fotos ainda estão chegando do WhatsApp.": { es: "{n} fotos todavía están llegando del WhatsApp." },
  "Só as 5 primeiras fotos vão para a unidade.": { es: "Solo las primeras 5 fotos van a la unidad." },
  "Carregar este veículo": { es: "Cargar este auto" },
  "Trazendo as fotos…": { es: "Trayendo las fotos…" },
  "Descartar estas fotos? Elas saem da lista e não viram unidade.": {
    es: "¿Descartar estas fotos? Salen de la lista y no se cargan como unidad.",
  },
  "Fotos descartadas.": { es: "Fotos descartadas." },
  "Há mais {n} lotes; eles aparecem conforme você carrega ou descarta estes.": {
    es: "Hay {n} lotes más; aparecen a medida que cargás o descartás estos.",
  },
  "Não consegui trazer as fotos deste lote. Tente de novo em um minuto.": {
    es: "No pude traer las fotos de este lote. Probá de nuevo en un minuto.",
  },
  "Algumas fotos ainda estão chegando do WhatsApp e ficaram de fora.": {
    es: "Algunas fotos todavía están llegando del WhatsApp y quedaron afuera.",
  },
  "Fotos trazidas do grupo do WhatsApp. Tire as que não forem deste veículo antes de ler.": {
    es: "Fotos traídas del grupo de WhatsApp. Quitá las que no sean de este auto antes de leer.",
  },
  "A unidade foi criada, mas o lote continua na lista do grupo. Descarte-o lá.": {
    es: "La unidad se creó, pero el lote sigue en la lista del grupo. Descartalo ahí.",
  },

  // ─── As rotas ──────────────────────────────────────────────────────────────
  "Não foi possível carregar as fotos do grupo.": { es: "No se pudieron cargar las fotos del grupo." },
  "Só gerentes escolhem o grupo do estoque.": { es: "Solo los gerentes eligen el grupo del stock." },
  "Esse grupo não está ligado nesta conta. Ligue-o em Conexões › Grupos.": {
    es: "Ese grupo no está vinculado en esta cuenta. Vinculalo en Conexiones › Grupos.",
  },
  "Não foi possível salvar o grupo do estoque. Tente de novo.": {
    es: "No se pudo guardar el grupo del stock. Probá de nuevo.",
  },
  "Só gerentes cadastram unidades.": { es: "Solo los gerentes cargan unidades." },
  "Escolha primeiro o grupo do estoque.": { es: "Elegí primero el grupo del stock." },
  "Alguma dessas fotos não é do grupo do estoque.": { es: "Alguna de esas fotos no es del grupo del stock." },
  "Essa unidade não é desta conta.": { es: "Esa unidad no es de esta cuenta." },
  "Não foi possível marcar as fotos do grupo. Tente de novo.": {
    es: "No se pudieron marcar las fotos del grupo. Probá de nuevo.",
  },
  "Foto não encontrada.": { es: "Foto no encontrada." },
  "Esta foto ainda está chegando do WhatsApp. Tente em um minuto.": {
    es: "Esta foto todavía está llegando del WhatsApp. Probá en un minuto.",
  },
  "Não foi possível abrir a foto.": { es: "No se pudo abrir la foto." },
} satisfies Record<string, { es: string }>;
