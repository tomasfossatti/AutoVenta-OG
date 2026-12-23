/**
 * Os textos do catálogo web — fork AutoVenta (migration 9910): a página pública
 * `/catalogo/<slug>` e a tarjeta da tela do catálogo que a liga.
 *
 * A chave é o português, como no resto do dicionário; o espanhol já é o
 * rioplatense, com voseo, porque estas frases só existem no fork.
 */
export const TEXTOS_AUTOVENTA_CATALOGO_WEB = {
  // ─── A página pública ──────────────────────────────────────────────────────
  "Domínio desconhecido.": { es: "Dominio desconocido." },
  "Não foi possível conferir o domínio.": { es: "No se pudo comprobar el dominio." },
  "Catálogo de veículos": { es: "Catálogo de autos" },
  "unidade disponível": { es: "unidad disponible" },
  "unidades disponíveis": { es: "unidades disponibles" },
  "Buscar por marca, modelo ou ano": { es: "Buscá por marca, modelo o año" },
  "Todas as marcas": { es: "Todas las marcas" },
  "Mais recentes": { es: "Más recientes" },
  "Menor preço": { es: "Menor precio" },
  "Maior preço": { es: "Mayor precio" },
  "Ano mais novo": { es: "Año más nuevo" },
  "Menos quilômetros": { es: "Menos kilómetros" },
  "Consultar preço": { es: "Consultar precio" },
  "Nenhuma unidade com esses filtros.": { es: "No hay unidades con esos filtros." },
  "Limpar filtros": { es: "Limpiar filtros" },
  "No momento não há unidades disponíveis. Escreva para nós e avisamos quando chegar o que você procura.": {
    es: "En este momento no hay unidades disponibles. Escribinos y te avisamos cuando entre lo que buscás.",
  },
  "Consultar por WhatsApp": { es: "Consultar por WhatsApp" },
  "Sem foto": { es: "Sin foto" },
  "Voltar ao catálogo": { es: "Volver al catálogo" },
  "Olá! Tenho interesse nesta unidade que vi no catálogo:": {
    es: "¡Hola! Me interesa esta unidad que vi en el catálogo:",
  },
  "Olá! Vi o catálogo e quero fazer uma consulta.": { es: "¡Hola! Vi el catálogo y quiero hacer una consulta." },
  "Foto anterior": { es: "Foto anterior" },
  "Próxima foto": { es: "Foto siguiente" },
  "Ver foto": { es: "Ver foto" },
  "Versão do veículo": { es: "Versión" },
  "Cor do veículo": { es: "Color" },
  "Condição do veículo": { es: "Condición" },
  "Os preços e a disponibilidade podem mudar. Confirme por WhatsApp antes de visitar.": {
    es: "Los precios y la disponibilidad pueden cambiar. Confirmalos por WhatsApp antes de venir.",
  },
  "Filtros do catálogo": { es: "Filtros del catálogo" },
  "Este catálogo não está disponível.": { es: "Este catálogo no está disponible." },
  "O link pode estar desatualizado, ou a unidade já foi vendida. Peça o link novo a quem o enviou.": {
    es: "Puede que el link esté desactualizado o que la unidad ya se haya vendido. Pedile el link nuevo a quien te lo mandó.",
  },
  "Muitas visitas seguidas. Espere um minuto e tente de novo.": {
    es: "Demasiadas visitas seguidas. Esperá un minuto y probá de nuevo.",
  },

  // ─── A tarjeta da tela do catálogo ─────────────────────────────────────────
  "Catálogo web": { es: "Catálogo web" },
  "Uma página pública com as unidades disponíveis, para compartilhar nas redes e no WhatsApp. Ela se atualiza sozinha com este catálogo.":
    {
      es: "Una página pública con las unidades disponibles, para compartir en redes y por WhatsApp. Se actualiza sola con este catálogo.",
    },
  "Publicar o catálogo web": { es: "Publicar el catálogo web" },
  "Número do botão de WhatsApp": { es: "Número del botón de WhatsApp" },
  "Com código do país, por exemplo 5493511234567. Sem número, a página não mostra o botão.": {
    es: "Con código de país, por ejemplo 5493511234567. Sin número, la página no muestra el botón.",
  },
  "Usar o número conectado": { es: "Usar el número conectado" },
  "Mostrar preços": { es: "Mostrar precios" },
  "Desligado, cada unidade aparece com “Consultar preço”.": {
    es: "Si lo desactivás, cada unidad aparece con “Consultar precio”.",
  },
  "Salvar catálogo web": { es: "Guardar" },
  "Catálogo web salvo.": { es: "Listo, el catálogo web quedó guardado." },
  "Link copiado.": { es: "Link copiado." },
  "Copiar o link": { es: "Copiar el link" },
  "Abrir a página": { es: "Abrir la página" },
  "A página está desligada. Ninguém consegue abrir o link até você publicar.": {
    es: "La página está apagada. Nadie puede abrir el link hasta que la publiques.",
  },
  "Só aparecem as unidades com ficha em estado Disponível.": {
    es: "Solo aparecen las unidades con ficha en estado Disponible.",
  },

  // ─── A rota ────────────────────────────────────────────────────────────────
  "Não foi possível carregar o catálogo web.": { es: "No se pudo cargar el catálogo web." },
  "Não foi possível salvar o catálogo web. Tente de novo.": {
    es: "No se pudo guardar el catálogo web. Probá de nuevo.",
  },
  "O número de WhatsApp precisa ter de 8 a 15 dígitos, com o código do país.": {
    es: "El número de WhatsApp tiene que tener entre 8 y 15 dígitos, con el código de país.",
  },
  "Só gerentes podem publicar o catálogo web.": { es: "Solo los gerentes pueden publicar el catálogo web." },
} as const;
