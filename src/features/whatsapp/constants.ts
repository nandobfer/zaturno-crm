/**
 * Constantes do canal WhatsApp (puras: cliente e servidor).
 */

/** Empresa sem número de WhatsApp ativo (ou número removido): todo envio falha com este código. */
export const WHATSAPP_NOT_CONFIGURED = "WHATSAPP_NOT_CONFIGURED"
export const WHATSAPP_NOT_CONFIGURED_MESSAGE = "O WhatsApp não está configurado para esta empresa."

/** Número escolhido para o envio está desativado (interruptor "Ativo", ZC-37). */
export const WHATSAPP_NUMBER_INACTIVE = "WHATSAPP_NUMBER_INACTIVE"
export const WHATSAPP_NUMBER_INACTIVE_MESSAGE = "O número de WhatsApp escolhido está desativado."

/** ZC-47: campanhas só saem pela Meta API (instância de WhatsApp Web é recusada na tela, na API e no MCP). */
export const CAMPAIGN_REQUIRES_META_NUMBER = "CAMPAIGN_REQUIRES_META_NUMBER"
export const CAMPAIGN_REQUIRES_META_MESSAGE = "Campanhas só podem ser enviadas por um número da Meta API."

/** Aba das Configurações com os números e os templates (caminho próprio, ZC-27). */
export const WHATSAPP_SETTINGS_SECTION = "whatsapp"
/** R1 (ZC-47): os números da Meta ficam na aba "Meta API" (`/whatsapp/meta`); o antigo `/numeros` cai nela. */
export const whatsAppSettingsHref = (slug: string) => `/${slug}/configuracoes/${WHATSAPP_SETTINGS_SECTION}/meta`
/** Aba "WhatsApp Web" (ZC-47); com `instancia`, abre a instância (atalho "Reconectar" do Atendimento). */
export const whatsAppWebSettingsHref = (slug: string) => `/${slug}/configuracoes/${WHATSAPP_SETTINGS_SECTION}/web`
export const whatsAppWebInstanceHref = (slug: string, instanceId: string) => `${whatsAppWebSettingsHref(slug)}?instancia=${instanceId}`

/** Eventos Pusher no canal `-all` da empresa (payload mínimo). */
export const WHATSAPP_NUMBER_EVENT = "whatsapp-number-updated"
export const WHATSAPP_TEMPLATES_EVENT = "whatsapp-templates-updated"

/** Janela de atendimento da Meta: texto livre só até 24 h após a última interação do cliente. */
export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000
