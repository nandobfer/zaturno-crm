/**
 * WhatsApp Web (ZC-47): canal de WhatsApp pela Evolution API v2, com várias instâncias por empresa. Copiado da
 * integração Evolution do Opex (`src/features/evolution-api/constants.ts`) e adaptado. Módulo PURO (tela e servidor).
 * Na interface da empresa o canal se chama sempre "WhatsApp Web"; "Evolution API" só na tela da integração.
 */

export const EVOLUTION_INTEGRATION_ID = "evolution" as const

/** Prefixo do webhook público por instância (`/api/webhooks/whatsapp-web/{instanceId}`). */
export const WHATSAPP_WEB_WEBHOOK_PATH = "/api/webhooks/whatsapp-web"
/** Header com o segredo da instância, enviado pela Evolution (`webhook.headers`). */
export const WHATSAPP_WEB_WEBHOOK_SECRET_HEADER = "x-zaturno-webhook-secret"

/** Eventos assinados no registro do webhook (nomes da Evolution, `webhook/set`). */
export const EVOLUTION_WEBHOOK_EVENTS = ["CONNECTION_UPDATE", "QRCODE_UPDATED", "MESSAGES_UPSERT", "MESSAGES_UPDATE"] as const
export type EvolutionWebhookEvent = (typeof EVOLUTION_WEBHOOK_EVENTS)[number]

/** Estado da conexão como a tela mostra. */
export type WhatsAppWebConnection = "disconnected" | "waiting" | "connected"

export const WHATSAPP_WEB_STATE_LABELS: Record<WhatsAppWebConnection, string> = {
    disconnected: "Desconectada",
    waiting: "Aguardando leitura",
    connected: "Conectada",
}

/** `open` | `connecting` | `close` (e `refused` no fim do limite de QR) → estado da tela. */
export function connectionStateOf(raw: string | null | undefined): WhatsAppWebConnection {
    if (raw === "open") return "connected"
    if (raw === "connecting") return "waiting"
    return "disconnected"
}

/** Validade de cada QR code (Baileys: o 1º dura ~60 s, os seguintes ~20 s; 40 s é a estimativa da tela). */
export const EVOLUTION_QR_TTL_MS = 40_000
/** Quantos QR codes a Evolution gera antes de desistir (`QRCODE_LIMIT`, padrão 30). */
export const EVOLUTION_QR_LIMIT = 30

/**
 * Configuração fixa de toda instância (ZC-47, sem opção na tela), enviada na criação e repetida no `settings/set`.
 * `readMessages` fica desligada: quem marca como lida é a "Confirmação de leitura" da instância.
 */
export const WHATSAPP_WEB_INSTANCE_SETTINGS = {
    // TODO(ZC-47): rejeitar chamadas pode virar opção da instância no futuro.
    rejectCall: true,
    msgCall: "",
    groupsIgnore: true,
    alwaysOnline: false,
    readStatus: false,
    syncFullHistory: true,
    readMessages: false,
} as const

/**
 * R4 (dono, 25/11/2026): o que acontece quando alguém responde pelo celular (mensagem enviada fora do CRM). Opção por
 * instância; padrão "Passar ao vendedor".
 */
export const PHONE_REPLY_MODES = ["passar_vendedor", "pausar_turno", "pausar_tempo"] as const
export type PhoneReplyMode = (typeof PHONE_REPLY_MODES)[number]
export const DEFAULT_PHONE_REPLY_MODE: PhoneReplyMode = "passar_vendedor"
export const DEFAULT_PHONE_REPLY_MINUTES = 30
export const PHONE_REPLY_MINUTES_MAX = 24 * 60

export const PHONE_REPLY_LABELS: Record<PhoneReplyMode, { label: string; description: string }> = {
    passar_vendedor: {
        label: "Passar ao vendedor",
        description: "Encerra o atendimento do agente e a conversa fica aguardando um vendedor assumir.",
    },
    pausar_turno: {
        label: "Pausar só o turno",
        description: "O agente descarta a resposta que estava preparando e volta na próxima mensagem do cliente.",
    },
    pausar_tempo: {
        label: "Pausar por um tempo",
        description: "O agente fica sem responder nesta conversa pelo tempo escolhido e depois volta sozinho.",
    },
}
export const PHONE_REPLY_REASON = "Respondida pelo celular"

/** Evento no canal da empresa: `{ instanceId, tipo }` (a tela invalida o cache; o QR nunca vai no payload). */
export const WHATSAPP_WEB_INSTANCE_EVENT = "whatsapp-web-instance-updated"
export const WHATSAPP_WEB_UPDATE_TYPES = ["conexao", "qrcode", "perfil", "webhook", "instancias", "sincronizacao"] as const
export type WhatsAppWebUpdateType = (typeof WHATSAPP_WEB_UPDATE_TYPES)[number]

export const WHATSAPP_WEB_UNAVAILABLE = "WHATSAPP_WEB_UNAVAILABLE"
export const WHATSAPP_WEB_UNAVAILABLE_MESSAGE = "O WhatsApp Web não está disponível no momento. Fale com o suporte."
export const WHATSAPP_WEB_DISCONNECTED = "WHATSAPP_WEB_DISCONNECTED"
export const WHATSAPP_WEB_DISCONNECTED_MESSAGE = "A instância de WhatsApp Web está desconectada."
export const WHATSAPP_WEB_INSTANCE_NOT_FOUND = "WHATSAPP_WEB_INSTANCE_NOT_FOUND"
export const WHATSAPP_WEB_AUDIT_ENTITY = "InstanciaWhatsAppWeb"

/** Trava de vaga das instâncias (feature `instancias_whatsapp_web`). */
export const WHATSAPP_WEB_PLAN_LOCKS = "whatsapp_web_instance_plan_locks"

/** Quanto esperar antes de tratar uma mensagem `fromMe` como enviada pelo celular (eco do próprio envio do CRM). */
export const FROM_ME_SETTLE_MS = 3_000

/** Sufixos de JID. */
export const GROUP_JID_SUFFIX = "@g.us"
export const USER_JID_SUFFIX = "@s.whatsapp.net"
export const LID_JID_SUFFIX = "@lid"
export const STATUS_BROADCAST_JID = "status@broadcast"

export const isGroupJid = (jid: string) => jid.endsWith(GROUP_JID_SUFFIX)
/** Conversa individual com um número (fora grupos, status, listas de transmissão, canais e `@lid` sem número). */
export const isPersonJid = (jid: string) => jid.endsWith(USER_JID_SUFFIX)
/** Número (só dígitos) de um JID de pessoa (`55319…@s.whatsapp.net`, com `:device` opcional). */
export function jidNumber(jid: string): string {
    return jid.split("@")[0]?.split(":")[0]?.replace(/\D/g, "") ?? ""
}
/** JID de pessoa a partir de um número digitado. */
export function numberToJid(number: string): string {
    return `${number.replace(/\D/g, "")}${USER_JID_SUFFIX}`
}
/** Mesmo JID sem o sufixo de dispositivo (`5531…:12@s.whatsapp.net` → `5531…@s.whatsapp.net`). */
export function normalizeJid(jid: string): string {
    const [user, server] = jid.split("@")
    if (!server) return jid
    return `${user?.split(":")[0] ?? ""}@${server}`
}

/** Nome do número da instância no envio/seletor: rótulo → nome do perfil → número → "WhatsApp Web". */
export function instanceTitle(instance: { rotulo?: string | null; profileName?: string | null; numero?: string | null }): string {
    return instance.rotulo?.trim() || instance.profileName?.trim() || instance.numero?.trim() || "WhatsApp Web"
}
