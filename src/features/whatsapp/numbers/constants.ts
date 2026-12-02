import type { PermissionKey } from "@/lib/permissions/catalog"

/** Valores do cadastro do número (puros: cliente e servidor; o modelo Mongoose importa daqui). */

export const WHATSAPP_NUMBER_STATUSES = ["conectada", "em_analise", "restrita", "credenciais_invalidas"] as const
export type WhatsAppNumberStatus = (typeof WHATSAPP_NUMBER_STATUSES)[number]

export const WHATSAPP_NUMBER_ORIGINS = ["manual", "embedded_signup"] as const
export type WhatsAppNumberOrigin = (typeof WHATSAPP_NUMBER_ORIGINS)[number]

export const READ_RECEIPT_MODES = ["nao_enviar", "ao_receber", "ao_abrir"] as const
export type ReadReceiptMode = (typeof READ_RECEIPT_MODES)[number]

export type CloudApiRegistrationOutcome = "registered" | "already_registered" | "registered_externally"

/** Situação de cada sincronização da coexistência (contatos e histórico do app WhatsApp Business, ZC-81). */
export const COEXISTENCE_SYNC_STATUSES = ["solicitada", "recebendo", "concluida", "falhou", "recusada"] as const
export type CoexistenceSyncStatus = (typeof COEXISTENCE_SYNC_STATUSES)[number]

/** A Meta só aceita o pedido de sincronização nas 24 h seguintes à conexão do número em coexistência. */
export const COEXISTENCE_SYNC_WINDOW_MS = 24 * 60 * 60 * 1000

/**
 * Quem pode listar os números para ESCOLHER o número de envio ou filtrar o Atendimento (só o resumo, sem
 * credenciais): Configurações › WhatsApp, Atendimento, campanhas e as configurações dos envios sem conversa.
 */
export const WHATSAPP_NUMBER_PICKER_PERMISSIONS: readonly PermissionKey[] = [
    "settings.whatsapp.view",
    "conversations.view",
    "campaigns.view",
    "settings.portfolio.view",
    "settings.sales.view",
]
