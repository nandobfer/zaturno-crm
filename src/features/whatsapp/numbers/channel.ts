/**
 * Canais de um número de envio da empresa (ZC-47). Módulo PURO (tela e servidor).
 * - `meta`: número da Meta (WhatsApp Cloud API, `whatsapp_numbers`): janela de 24 h e templates.
 * - `web`: instância de WhatsApp Web (Evolution API, `whatsapp_web_instances`): texto livre a qualquer momento.
 */
export const WHATSAPP_CHANNELS = ["meta", "web"] as const
export type WhatsAppChannel = (typeof WHATSAPP_CHANNELS)[number]

export const WHATSAPP_CHANNEL_LABELS: Record<WhatsAppChannel, string> = {
    meta: "Meta API",
    web: "WhatsApp Web",
}

/** Nome do canal na dica do selo da conversa. */
export const WHATSAPP_CHANNEL_DESCRIPTIONS: Record<WhatsAppChannel, string> = {
    meta: "WhatsApp oficial (Meta)",
    web: "WhatsApp Web",
}

/** A janela de 24 h (e os templates fora dela) só existe na Meta. */
export const channelHasWindow = (canal: WhatsAppChannel | null | undefined): boolean => canal !== "web"

/** Conexão de uma instância de WhatsApp Web nas telas (números da Meta não têm). */
export type WhatsAppWebConnectionLabel = "conectada" | "desconectada" | "aguardando"
