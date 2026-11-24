/** Configuração da empresa em Configurações › Vendas. */
export interface SalesSettingsDto {
    exibirCanceladas: boolean
    /** Quem vê pode alterar (`settings.sales.preferences.edit`). */
    podeEditar: boolean
    atualizadoEm: string | null
}

/** Envio de propostas e cotações pelo WhatsApp (Configurações › Vendas, ZC-37). */
export interface DocumentSendingDto {
    whatsappNumberId: string | null
    regra: "conversa_recente" | "numero_configurado"
    /** Problema do número de envio (desativado, removido, sem número) para o aviso da tela. */
    avisoNumero: string | null
    podeEditar: boolean
}

/** Configuração efetiva do histórico do cliente para quem vê: preferência própria ?? padrão da empresa. */
export interface ClientHistoryPreferenceDto {
    empresa: boolean
    /** `null` = segue o padrão da empresa. */
    usuario: boolean | null
    efetiva: boolean
}
