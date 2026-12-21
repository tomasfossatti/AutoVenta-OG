/**
 * Los textos del modelo de seguimiento de concesionaria — fork AutoVenta.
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
} as const;
