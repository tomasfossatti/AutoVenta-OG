/**
 * LOS AVISOS DE LA CENTRAL, EN ESPAÑOL AL LEERLOS — fork AutoVenta.
 *
 * Los avisos (`agent_inbox_items.title`/`body`) se guardan ya escritos. El
 * upstream los traduce al guardarlos, generador por generador, pero muchos
 * todavía escriben portugués fijo (medido en producción, 2026-12-20:
 * `WhatsApp "…" fora do ar (FAILED)` y "As respostas da IA estão esperando a
 * janela de envio abrir"). Son ~80 lugares entre TypeScript y funciones SQL.
 *
 * Arreglarlos uno por uno llenaría de cambios los archivos del upstream. Acá se
 * traduce en un solo punto, al leer, lo que además corrige los avisos que ya
 * quedaron guardados en portugués.
 *
 * Orden: frases fijas de este archivo → fragmentos con datos adentro (nombre
 * del número, estado, horario). No pasa por el diccionario a propósito: el
 * aviso puede llevar datos que escribió el operador (nombre de un flujo, de un
 * contacto), y eso no se traduce. Lo que no reconoce queda como estaba: nunca
 * rompe un aviso.
 */
import type { Idioma } from "./idiomas";

/** Títulos y cuerpos fijos que el diccionario no tiene. */
const FRASES: Readonly<Record<string, string>> = {
  "As respostas da IA estão esperando a janela de envio abrir":
    "Las respuestas de la IA esperan a que abra la ventana de envío",
  "Nenhuma mensagem entra nem sai por esta conexão até ela voltar.":
    "No entra ni sale ningún mensaje por esta conexión hasta que vuelva.",
  "Enquanto isso não acontecer, nenhuma mensagem entra nem sai por esta conexão.":
    "Mientras tanto, no entra ni sale ningún mensaje por esta conexión.",
  "Uma mensagem de WhatsApp não entrou no CRM": "Un mensaje de WhatsApp no entró al CRM",
  "Uma mensagem do número oficial não entrou no CRM": "Un mensaje del número oficial no entró al CRM",
  "Uma mensagem do número oficial ficou sem atendimento": "Un mensaje del número oficial quedó sin atender",
  "Atendimento que precisa de um humano": "Una conversación necesita a una persona",
  "O catálogo por feed não está sincronizando": "El catálogo por feed no se está sincronizando",
  "Confirme a presença no compromisso": "Confirmá la asistencia a la cita",
  "Presença sem confirmação há mais tempo": "Asistencia sin confirmar hace tiempo",
  "Link da reunião precisa de atenção": "El link de la reunión necesita atención",
  "O acompanhamento não conseguiu enviar a mensagem": "El seguimiento no pudo enviar el mensaje",
  "A recuperação não foi iniciada": "La recuperación no se inició",
};

/** Fragmentos con datos adentro. Se aplican todos, en orden, sobre el texto. */
const FRAGMENTOS: ReadonlyArray<readonly [RegExp, string]> = [
  // Salud de la conexión (lib/channels/health.ts).
  [/WhatsApp "(.+?)" fora do ar \((.+?)\)/g, 'WhatsApp "$1" sin conexión ($2)'],
  [/WhatsApp "(.+?)" desconectado — precisa escanear o QR de novo/g, 'WhatsApp "$1" desconectado: hay que volver a escanear el QR'],
  [/WhatsApp "(.+?)" está preso em "Conectando…"/g, 'WhatsApp "$1" quedó trabado en "Conectando…"'],
  [/WhatsApp "(.+?)" não voltou depois das tentativas automáticas de religar/g, 'WhatsApp "$1" no volvió después de los intentos automáticos de reconexión'],
  [/Não foi possível verificar a conexão "(.+?)"/g, 'No se pudo verificar la conexión "$1"'],
  [/Conexão "(.+?)": o servidor de WhatsApp recusou a chave de acesso/g, 'Conexión "$1": el servidor de WhatsApp rechazó la clave de acceso'],
  // El cuerpo nombra la variable de la clave del servidor: se toma del texto
  // original ($1) para que este archivo no nombre el proveedor (lint:channels).
  [
    /Escanear o QR não resolve: a chave que o CRM usa para falar com o servidor de WhatsApp não confere com a que o servidor espera\. Enquanto isso durar, nenhuma mensagem entra nem sai por NENHUMA conexão\. Quem cuida do servidor precisa conferir a (\S+) do \.env e recriar o contêiner do WhatsApp\./g,
    "Escanear el QR no lo resuelve: la clave que usa el CRM para hablar con el servidor de WhatsApp no coincide con la que espera el servidor. Mientras siga así, no entra ni sale ningún mensaje por NINGUNA conexión. Quien administra el servidor tiene que revisar la $1 del .env y recrear el contenedor de WhatsApp.",
  ],
  [
    /A conexão está presa em "Conectando…" e as (\d+) tentativas de religar não a trouxeram de volta\. Nenhuma mensagem entra nem sai por este número\. Abra Conexões e use Reconectar: no modo padrão ele não pede o QR de novo\./g,
    'La conexión quedó trabada en "Conectando…" y los $1 intentos de reconexión no la recuperaron. No entra ni sale ningún mensaje por este número. Abrí Conexiones y usá Reconectar: en el modo normal no pide el QR de nuevo.',
  ],
  [
    /A conexão está nesse estado há mais de (\d+) minutos, e nesse estado nenhuma mensagem entra nem sai\. O sistema vai tentar religá-la sozinho; se as tentativas acabarem sem volta, este aviso sobe para crítico\./g,
    "La conexión está en ese estado hace más de $1 minutos, y así no entra ni sale ningún mensaje. El sistema va a intentar reconectarla solo; si los intentos se terminan sin éxito, este aviso pasa a crítico.",
  ],
  // Ventana de envío cerrada (lib/agent-engine/pacing/aviso-de-janela.ts).
  [
    /A janela de envio deste número é (.+?) \(fuso (.+?)\), e agora está fechada\./g,
    "La ventana de envío de este número es $1 (zona horaria $2) y ahora está cerrada.",
  ],
  [
    /Este número está com \*\*envio aos domingos desligado\*\*, e a janela de horário é (.+?) \(fuso (.+?)\)\./g,
    "Este número tiene **el envío de los domingos apagado**, y la ventana horaria es $1 (zona horaria $2).",
  ],
  [/Quem escrever agora recebe resposta a partir de (.+?)\. /g, "Quien escriba ahora recibe respuesta a partir del $1. "],
  [
    /Nenhuma mensagem se perde — os turnos ficam na fila e saem na abertura\./g,
    "No se pierde ningún mensaje: quedan en la cola y salen cuando abre la ventana.",
  ],
  [
    /Se quiser que o agente responda aos domingos, ligue "Enviar aos domingos" em Conexões › Anti-ban\./g,
    'Si querés que el agente responda los domingos, activá "Enviar los domingos" en Conexiones › Anti-ban.',
  ],
  [/Não é preciso fazer nada: as respostas saem sozinhas na abertura\./g, "No hace falta hacer nada: las respuestas salen solas cuando abre la ventana."],
];

export function traducirAviso(texto: string, idioma: Idioma): string;
export function traducirAviso(texto: string | null, idioma: Idioma): string | null;
export function traducirAviso(texto: string | null, idioma: Idioma): string | null {
  if (texto === null || idioma !== "es") return texto;
  const fija = FRASES[texto];
  if (fija !== undefined) return fija;
  return FRAGMENTOS.reduce((acumulado, [patron, reemplazo]) => acumulado.replace(patron, reemplazo), texto);
}

/** Traduce `title` y `body` de una lista de avisos sin tocar el resto. */
export function traducirAvisos<T extends { title: string; body?: string | null }>(items: T[], idioma: Idioma): T[] {
  if (idioma !== "es") return items;
  return items.map((item) => ({
    ...item,
    title: traducirAviso(item.title, idioma),
    ...(item.body === undefined ? {} : { body: traducirAviso(item.body, idioma) }),
  }));
}
