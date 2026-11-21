export interface LegalVersionSummary {
    versao: number
    publicadoEm: string
    publicadoPor: string
    publicadoPorNome: string | null
    notas: string
}

export interface LegalVersionDto extends LegalVersionSummary {
    termosDeUso: string
    politicaPrivacidade: string
}

export interface LegalOverviewDto {
    vigente: LegalVersionDto | null
    historico: LegalVersionSummary[]
}

/** O que o usuário logado precisa para aceitar a versão vigente. */
export interface MyLegalDto {
    vigente: LegalVersionDto | null
    versaoAceita: number | null
    aceitoEm: string | null
    aceiteNecessario: boolean
}
