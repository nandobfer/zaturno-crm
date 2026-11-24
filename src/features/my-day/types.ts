import type { ClientImportanceDto } from "@/features/client-importance/types"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import type { WhoToServeReasonType } from "./constants"
import type { MorningSummarySettingsData } from "./schemas"

/**
 * Um motivo de "Quem atender hoje"; `dias` em "Volta ao Bolsão em {n} dias" e em "Visita vencida há {n} dias"
 * (`visita_vencida` sem `dias` = "Nunca visitado").
 */
export interface WhoToServeReason {
    tipo: WhoToServeReasonType
    dias?: number
}

export interface WhoToServeItemDto {
    id: string
    razaoSocial: string
    nomeFantasia: string | null
    cidade: string
    uf: string
    filialNome: string | null
    importancia: ClientImportanceDto
    ultimaCompraEm: string | null
    /** Lead em andamento (preenche Nova tarefa e Agendar compromisso). */
    leadId: string | null
    motivos: WhoToServeReason[]
    /** Localização conhecida (raio do check-in no aparelho; issue #51). */
    localizacao?: { latitude: number; longitude: number } | null
}

export interface WhoToServeResponse {
    itens: WhoToServeItemDto[]
    /** Todos os clientes da carteira com algum motivo (a lista mostra os primeiros). */
    total: number
}

/** Preferências do vendedor no Meu dia, mais o que a empresa configurou (para o texto explicativo). */
export interface MyDayPreferencesDto {
    celular: string
    receberResumo: boolean
    empresa: { ativo: boolean; horario: string; dias: number[] }
    /** "Visualizar como": as preferências são de quem está logado, então o cartão fica somente leitura. */
    somenteLeitura: boolean
}

/** Template escolhido no Resumo matinal (cópia do formato, usada no envio). */
export type MorningSummaryTemplateDto = Pick<WhatsAppTemplateDto, "templateId" | "name" | "language" | "header" | "body" | "buttons">

export interface MorningSummarySettingsDto extends Omit<MorningSummarySettingsData, "template"> {
    template: (MorningSummaryTemplateDto & { variaveis: NonNullable<MorningSummarySettingsData["template"]>["variaveis"] }) | null
    /** Problema do número de envio (desativado, removido, sem número) para o aviso da tela; `null` sem problema. */
    avisoNumero?: string | null
}
