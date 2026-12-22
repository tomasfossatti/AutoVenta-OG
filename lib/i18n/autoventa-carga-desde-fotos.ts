/**
 * Os textos da carga de unidade pelas fotos — fork AutoVenta, etapa 2 do stock
 * por fotos: a tarjeta da tela do catálogo, a rota que lê as fotos e o ponto
 * de IA que aparece em IA › Provedores.
 *
 * A chave é o português, como no resto do dicionário; o espanhol é o
 * rioplatense, com voseo, porque estas frases só existem no fork.
 */
export const TEXTOS_AUTOVENTA_CARGA_DESDE_FOTOS = {
  // ─── A tarjeta ─────────────────────────────────────────────────────────────
  "Carregar um veículo pelas fotos": { es: "Cargar un auto desde fotos" },
  "Suba as fotos que você recebeu da unidade (e, se quiser, o texto da mensagem). A IA propõe a ficha e você revisa antes de criar.": {
    es: "Subí las fotos que te mandaron de la unidad (y, si querés, el texto del mensaje). La IA arma la ficha y vos la revisás antes de crearla.",
  },
  "Escolher fotos": { es: "Elegir fotos" },
  "Adicionar fotos": { es: "Agregar fotos" },
  "Foto {n}": { es: "Foto {n}" },
  "Tirar a foto {n}": { es: "Quitar la foto {n}" },
  "Texto que veio com as fotos (opcional)": { es: "Texto que vino con las fotos (opcional)" },
  "Ex.: Hilux SRV 2020, 80 mil km, U$S 30.000": { es: "Ej.: Hilux SRV 2020, 80 mil km, U$S 30.000" },
  "Ler as fotos": { es: "Leer las fotos" },
  "Lendo as fotos…": { es: "Leyendo las fotos…" },
  "Não consegui ler as fotos.": { es: "No pude leer las fotos." },
  "Confira cada campo antes de criar: a IA pode ler errado um número.": {
    es: "Revisá cada campo antes de crearla: la IA puede leer mal un número.",
  },
  "As fotos parecem ser de mais de um veículo. A ficha abaixo é do que mais aparece; tire as fotos que não forem dele.": {
    es: "Las fotos parecen ser de más de un auto. La ficha de abajo es del que más aparece; descartá y volvé a subir solo las suyas.",
  },
  "A IA não encontrou": { es: "La IA no encontró" },
  "Escreva o nome da unidade.": { es: "Escribí el nombre de la unidad." },
  "Criar a unidade": { es: "Crear la unidad" },
  "Unidade criada com as fotos.": { es: "Unidad creada con sus fotos." },
  "Unidade criada, mas só {subidas} de {total} fotos subiram. Adicione o resto em Fotos.": {
    es: "La unidad se creó, pero solo subieron {subidas} de {total} fotos. Agregá las que faltan desde Fotos.",
  },

  // ─── A rota ────────────────────────────────────────────────────────────────
  "Muitas leituras seguidas. Espere alguns minutos e tente de novo.": {
    es: "Demasiadas lecturas seguidas. Esperá unos minutos y probá de nuevo.",
  },
  "Envie até 5 fotos de até 5 MB cada uma.": { es: "Subí hasta 5 fotos de hasta 5 MB cada una." },
  "Falha ao processar o envio das fotos.": { es: "No se pudo procesar el envío de las fotos." },
  "Envie ao menos uma foto.": { es: "Subí al menos una foto." },
  "A IA ainda não está configurada nesta empresa. Configure um provedor em IA › Provedores.": {
    es: "La IA todavía no está configurada en esta empresa. Configurá un proveedor en IA › Proveedores.",
  },
  'O modelo de IA configurado não lê fotos. Quem administra a conta escolhe, em IA › Provedores › "Ler as fotos de um veículo", um modelo que veja imagens (por exemplo, Gemini Flash).': {
    es: 'El modelo de IA configurado no lee fotos. Quien administra la cuenta elige, en IA › Proveedores › "Leer las fotos de un auto", un modelo que vea imágenes (por ejemplo, Gemini Flash).',
  },
  "O limite de gasto com IA deste mês foi atingido. Ajuste em Uso de IA › Orçamento.": {
    es: "Se alcanzó el límite de gasto en IA de este mes. Ajustalo en Uso de IA › Presupuesto.",
  },
  "A IA não conseguiu ler estas fotos. Tente com fotos mais nítidas ou cadastre a unidade à mão.": {
    es: "La IA no pudo leer estas fotos. Probá con fotos más nítidas o cargá la unidad a mano.",
  },
  "O provedor de IA não respondeu. Tente de novo em alguns minutos.": {
    es: "El proveedor de IA no respondió. Probá de nuevo en unos minutos.",
  },

  // ─── O ponto de IA (IA › Provedores e Execuções) ───────────────────────────
  "Ler as fotos de um veículo": { es: "Leer las fotos de un auto" },
  "Lê as fotos do estoque que a agência sobe no Catálogo e propõe a ficha da unidade (marca, modelo, ano, km, preço) para a pessoa revisar.": {
    es: "Lee las fotos del stock que la agencia sube en Catálogo y propone la ficha de la unidad (marca, modelo, año, km, precio) para que una persona la revise.",
  },
  "O botão de carregar um veículo pelas fotos não propõe nada e a unidade tem de ser cadastrada à mão.": {
    es: "El botón de cargar un auto desde fotos no propone nada y la unidad hay que cargarla a mano.",
  },
} satisfies Record<string, { es: string }>;
