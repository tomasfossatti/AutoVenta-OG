/**
 * Los textos de los modelos de seguimiento de concesionaria y del filtro por
 * canal del gatilho de silencio — fork AutoVenta.
 *
 * La chave é o português, como no resto do dicionário; o espanhol já é o
 * rioplatense. O nome do modelo não entra: ele vira o `name` do ponteiro no
 * banco e já nasce em espanhol (`lib/autoventa/modelo-seguimiento-interesado.ts`).
 */
export const TEXTOS_AUTOVENTA_SEGUIMIENTOS = {
  "Interessado sem resposta": { es: "Interesado sin respuesta" },
  "O interessado perguntou por um carro, a agência respondeu e ele parou de responder.": {
    es: "El interesado consultó por un auto, la agencia le respondió y dejó de contestar.",
  },
  "Um dia sem resposta do interessado depois que a agência respondeu.": {
    es: "Un día sin respuesta del interesado después de que la agencia le contestó.",
  },
  "Interessado sem resposta nas redes": { es: "Interesado sin respuesta en redes" },
  "O interessado escreveu pelo Instagram ou pelo Facebook, a agência respondeu e ele parou de responder.": {
    es: "El interesado escribió por Instagram o Facebook, la agencia le respondió y dejó de contestar.",
  },
  "20 horas sem resposta do interessado no Instagram ou no Facebook, dentro da janela de 24 horas da Meta.": {
    es: "20 horas sin respuesta del interesado en Instagram o Facebook, dentro de la ventana de 24 horas de Meta.",
  },
  "Canais (opcional)": { es: "Canales (opcional)" },
  "Só entra quem ficou em silêncio numa conversa destes canais. Nenhum marcado = todos. No Instagram e no Facebook só dá para escrever até 24 horas depois da última mensagem do cliente.":
    {
      es: "Solo entra quien se quedó callado en una conversación de estos canales. Ninguno marcado = todos. En Instagram y Facebook solo se puede escribir hasta 24 horas después del último mensaje del cliente.",
    },
} as const;
