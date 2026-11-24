import { z } from "zod"

/** Evento (canal da empresa) quando o padrão da empresa muda: refaz a configuração efetiva. */
export const SALES_SETTINGS_EVENT = "sales-settings-updated"

/** Padrão da empresa: exibir e contabilizar as canceladas no histórico do cliente. */
export const DEFAULT_SHOW_CANCELLED = true

export const salesPreferencesSchema = z.object({ exibirCanceladas: z.boolean({ message: "Informe se as canceladas aparecem." }) })
export type SalesPreferencesInput = z.infer<typeof salesPreferencesSchema>

/**
 * Envio de propostas e cotações pelo WhatsApp (ZC-37): o número de envio (clientes sem conversa, ou sempre, pela
 * regra) e a regra para cliente que já tem conversa. `conversa_recente` = a conversa mais recente do contato num
 * número ativo; `numero_configurado` = sempre o número escolhido.
 */
export const DOCUMENT_SEND_RULE_OPTIONS = [
    { value: "conversa_recente", label: "Conversa mais recente do cliente" },
    { value: "numero_configurado", label: "Sempre o número de envio" },
] as const

export const documentSendingSchema = z.object({
    whatsappNumberId: z.string().regex(/^[a-f0-9]{24}$/i, "Escolha o número de envio").nullable(),
    regra: z.enum(["conversa_recente", "numero_configurado"], { message: "Escolha a regra de envio" }),
})
export type DocumentSendingInput = z.infer<typeof documentSendingSchema>

/** Preferência do usuário: o mesmo formato (apagar = `DELETE`). */
export const clientHistoryPreferenceSchema = salesPreferencesSchema
export type ClientHistoryPreferenceInput = SalesPreferencesInput
