import type { PresetFiltersInput, SegmentInput } from "@/features/campaigns/schemas"
import type { AudiencePresetIcon } from "./constants"

export interface AudiencePresetDto {
    id: string
    nome: string
    descricao: string
    icone: AudiencePresetIcon
    /** Filtros como gravados (o período pode estar como atalho relativo). */
    filtros: PresetFiltersInput
    ativo: boolean
    /** Público que toda empresa recebe (editável e desativável). */
    padrao: boolean
}

/** Público pronto disponível na etapa Segmento: filtros com as datas do dia e a contagem de hoje. */
export interface ReadyAudienceDto {
    id: string
    nome: string
    descricao: string
    icone: AudiencePresetIcon
    filtros: SegmentInput["filtros"]
    clientes: number
}
