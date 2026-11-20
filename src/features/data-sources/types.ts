import type { ConnectorId, DataEntity } from "./constants"
import type { InboundEntity } from "./schemas"

/** Valor escolhido na tela: um conector ou "cadastro e planilha" (sem fonte). */
export type SourceChoice = ConnectorId | "manual"

export interface SourceOptionDto {
    valor: SourceChoice
    rotulo: string
    disponivel: boolean
    /** Por que a opção está indisponível ("Em desenvolvimento"…). */
    motivo: string | null
}

export interface EntitySourceDto {
    entidade: DataEntity
    rotulo: string
    fonte: { id: string; nome: string; conector: ConnectorId } | null
    /** Registros da entidade na empresa e quantos vieram da fonte atual. */
    total: number
    daFonte: number
    sincronizadoEm: string | null
    falha: { em: string; erro: string } | null
    opcoes: SourceOptionDto[]
}

export interface DataSourceSettingsDto {
    entidades: EntitySourceDto[]
}

/** Token da API de entrada como a tela vê (nunca o valor nem o hash). */
export interface ApiTokenDto {
    id: string
    nome: string
    prefixo: string
    entidades: InboundEntity[]
    criadoEm: string
    ultimoUsoEm: string | null
    /** Token do sistema que também alcança esta empresa: só leitura na aba da empresa. */
    sistema: boolean
}

/** Token do sistema, como Administração › Integrações › API do CRM mostra. */
export interface SystemApiTokenDto extends Omit<ApiTokenDto, "sistema"> {
    empresas: Array<{ id: string; nome: string; slug: string }>
}

/** Tela dos tokens do sistema: os tokens e as empresas ativas para escolher. */
export interface SystemApiTokensDto {
    tokens: SystemApiTokenDto[]
    empresas: Array<{ id: string; nome: string; slug: string }>
}
