import type { AiFeatureAvailability } from "@/features/ai/types"
import type { ClassificadorSignal, IndicationReason, RepurchaseStatus, SignalWeights } from "./constants"
import type { MissingItem } from "./engine/enable-rules"
import type { ClassificadorConfig } from "./schemas"

/** DTOs do Agente Classificador. Valores em dinheiro nunca saem daqui: o sinal Valor é só nota. */

export interface ClassificadorClassDto {
    id: string
    nome: string
    cor: string
    notaMin: number
}

export interface ClassificadorExecutionDto {
    /** Reclassificação em andamento ou pedida ("A base está sendo reclassificada…"). */
    rodando: boolean
    concluidaEm: string | null
    falha: string | null
}

export interface ClassificadorSuggestionDto {
    pesos: SignalWeights
    notasMinimas: number[]
    justificativa: string
    em: string
}

export interface ClassificadorSettingsDto {
    /** Interruptor da empresa. */
    ativo: boolean
    /** Interruptor global (Integrações › Inteligência artificial › Agente Classificador). Desligado, o da empresa não vale. */
    global: boolean
    config: Omit<ClassificadorConfig, "classes"> & { classes: ClassificadorClassDto[] }
    faltando: MissingItem[]
    execucao: ClassificadorExecutionDto
    classificadoEm: string | null
    sugestaoIa: ClassificadorSuggestionDto | null
    ia: { pesos: AiFeatureAvailability; afins: AiFeatureAvailability }
    updatedAt: string | null
}

/** Estado leve para as telas (menu, lista de clientes, segmento): sem permissão própria. */
export interface ClassificadorStatusDto {
    ativo: boolean
    classes: ClassificadorClassDto[]
    afinsAtivos: boolean
}

export interface PreviewDto {
    classes: Array<{ id: string; nome: string; cor: string; atual: number; nova: number }>
    recompra: Array<{ status: RepurchaseStatus; atual: number; nova: number }>
    sobem: number
    descem: number
    total: number
}

/** Selo do cliente (lista, carteira, ficha). `classe: null` = "Sem classe". */
export interface ClientClassificadorBadgeDto {
    classe: { id: string; nome: string; cor: string } | null
    nota: number | null
    recompra: RepurchaseStatus
    proximaCompraEm: string | null
}

export interface ClientClassificadorDto {
    ativo: boolean
    badge: ClientClassificadorBadgeDto | null
    sinais: Array<{ sinal: ClassificadorSignal; nota: number; peso: number }>
    mudanca: { de: { nome: string; cor: string }; em: string } | null
    frequenciaMediaDias: number | null
    ultimaCompraEm: string | null
}

export interface ClassChangeDto {
    em: string
    de: { nome: string; cor: string } | null
    para: { nome: string; cor: string } | null
}

export interface AffinityDto {
    id: string
    produtoA: { id: string; nome: string; sku: string; ativo: boolean }
    produtoB: { id: string; nome: string; sku: string; ativo: boolean }
    justificativa: string
    ativo: boolean
    sugeridoPorIa: boolean
    clientes: number | null
}

export interface AudienceClassificadorDto {
    indicados: number
    porMotivo: Array<{ motivo: IndicationReason; total: number }>
    porClasse: Array<{ id: string; nome: string; cor: string; total: number }>
    /** Nenhum produto da campanha tem compra no histórico. */
    semHistoricoProdutos: boolean
    /** Há par ativo (sem nenhum, o motivo Afinidade não aparece). */
    afinsAtivos: boolean
    amostra: Array<{ id: string; razaoSocial: string; classe: { nome: string; cor: string } | null; motivo: IndicationReason; nota: number | null }>
}

export interface OpportunityDto {
    id: string
    razaoSocial: string
    classe: { id: string; nome: string; cor: string } | null
    nota: number | null
    recompra: RepurchaseStatus
    vendedorNome: string | null
    filialNome: string | null
    ultimaCompraEm: string | null
    frequenciaMediaDias: number | null
    proximaCompraEm: string | null
}

export interface OpportunitiesResponse {
    items: OpportunityDto[]
    total: number
    nextOffset: number | null
    totais: Array<{ classeId: string; momento: number; atrasado: number }>
    classes: ClassificadorClassDto[]
}

export interface ResponseRate {
    enviados: number
    respostas: number
    /** 0 a 1; `null` sem envio. */
    taxa: number | null
}

export interface IndicationResultsDto {
    campanhas: Array<{ id: string; codigo: string; nome: string; aprovadaEm: string | null; indicados: ResponseRate; naoIndicados: ResponseRate; diferencaPp: number | null }>
    porMotivo: Array<{ motivo: IndicationReason } & ResponseRate>
    porClasse: Array<{ nome: string; cor: string } & ResponseRate>
    periodo: { de: string; ate: string }
}
