/** Configuração da empresa em Configurações › Vendas. */
export interface SalesSettingsDto {
    exibirCanceladas: boolean
    /** Quem vê pode alterar (`settings.sales.preferences.edit`). */
    podeEditar: boolean
    atualizadoEm: string | null
}

/** Configuração efetiva do histórico do cliente para quem vê: preferência própria ?? padrão da empresa. */
export interface ClientHistoryPreferenceDto {
    empresa: boolean
    /** `null` = segue o padrão da empresa. */
    usuario: boolean | null
    efetiva: boolean
}
