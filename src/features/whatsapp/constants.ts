/**
 * Constantes do canal WhatsApp (puras: cliente e servidor).
 */

/** Empresa sem número de WhatsApp cadastrado (ou removido): todo envio falha com este código. */
export const WHATSAPP_NOT_CONFIGURED = "WHATSAPP_NOT_CONFIGURED"
export const WHATSAPP_NOT_CONFIGURED_MESSAGE = "O WhatsApp não está configurado para esta empresa."

/** Aba das Configurações com o cadastro do número e os templates (caminho próprio, ZC-27). */
export const WHATSAPP_SETTINGS_SECTION = "whatsapp"
export const whatsAppSettingsHref = (slug: string) => `/${slug}/configuracoes/${WHATSAPP_SETTINGS_SECTION}/numero`

/** Eventos Pusher no canal `-all` da empresa (payload mínimo). */
export const WHATSAPP_NUMBER_EVENT = "whatsapp-number-updated"
export const WHATSAPP_TEMPLATES_EVENT = "whatsapp-templates-updated"

/** Janela de atendimento da Meta: texto livre só até 24 h após a última interação do cliente. */
export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000
