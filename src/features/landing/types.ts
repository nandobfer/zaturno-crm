import type { LandingContent } from "./schemas"

export interface LandingVersionSummary {
    versao: number
    publicadoEm: string
    publicadoPor: string
    publicadoPorNome: string | null
    notas: string
}

export interface LandingVersionDto extends LandingVersionSummary {
    conteudo: LandingContent
}

export interface LandingOverviewDto {
    /** `null` sem publicação: a página usa o conteúdo de fábrica. */
    vigente: LandingVersionDto | null
    historico: LandingVersionSummary[]
}
