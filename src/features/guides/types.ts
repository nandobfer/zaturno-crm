import type { GuideContent } from "./schemas"

/** DTOs dos guias de primeiros passos (ZC-24). */

export interface GuideSummaryDto {
    id: string
    rota: string
    rotaTitulo: string
    titulo: string
    ativo: boolean
    arquivado: boolean
    versaoAtiva: number | null
    publicadoEm: string | null
    publicadoPorNome: string | null
    temRascunho: boolean
    /** Elementos não encontrados na última verificação (aviso do editor). */
    alvosAusentes: number
    rev: number
}

export interface GuideVersionSummaryDto {
    versao: number
    publicadoEm: string
    publicadoPor: string
    publicadoPorNome: string | null
    notas: string
    reexibir: boolean
}

export interface GuideVersionDto extends GuideVersionSummaryDto {
    conteudo: GuideContent
}

export interface GuideMissingTargetDto {
    alvo: string
    caminho: string
    versao: number
    ultimaVez: string
    vezes: number
    /** Títulos dos passos da versão ativa que usam o elemento. */
    passos: string[]
}

export interface GuideDetailDto {
    id: string
    rota: string
    rotaTitulo: string
    escopo: "empresa" | "global"
    ativo: boolean
    arquivado: boolean
    versaoAtiva: number | null
    rev: number
    /** Rascunho salvo; `null` = igual à vigente (ou, sem publicação, o conteúdo inicial). */
    rascunho: GuideContent | null
    rascunhoEm: string | null
    vigente: GuideVersionDto | null
    historico: GuideVersionSummaryDto[]
    alvosAusentes: GuideMissingTargetDto[]
}

/** Guia como a pessoa vê na tela: só a versão ativa. */
export interface GuideRuntimeDto {
    id: string
    rota: string
    versao: number
    conteudo: GuideContent
}

export interface GuideCurrentDto {
    guia: GuideRuntimeDto | null
    /** Exibição automática: primeira visita, ou versão publicada com "Mostrar de novo" posterior à vista. */
    exibirAgora: boolean
}

/** Tamanho do painel do guia no computador (px), da integração Guias. */
export interface GuideWindowDto {
    largura: number
    altura: number
}

export interface GuideRouteOptionDto {
    padrao: string
    titulo: string
    escopo: "empresa" | "global"
    /** Guia existente (não arquivado) da rota. */
    guiaId: string | null
}

export interface GuideTargetOptionDto {
    id: string
    caminho: string
    rota: string
    abridor: string | null
}

/** Guia e passo à vista, enviados ao assistente com a mensagem do rodapé do guia. */
export interface GuideScreenContext {
    id: string
    versao: number
    titulo: string
    passo: number
    totalPassos: number
    tituloPasso: string
    textoPasso: string
}

/** Contexto da tela enviado com cada mensagem do assistente. */
export interface ScreenContext {
    caminho: string
    /** Ids `data-guide` visíveis agora na tela. */
    alvos: string[]
    guia?: GuideScreenContext
}

/** Realce pedido pelo agente (linha `client-action` do stream). */
export interface HighlightAction {
    kind: "highlight"
    alvos: string[]
    legenda: string
}
