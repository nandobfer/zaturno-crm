/** DTOs dos guias de primeiros passos (ZC-24): os da administração e da exibição vêm do módulo `/guias` (ZC-76). */

export type {
    GuideCurrentDto,
    GuideDetailDto,
    GuideMissingTargetDto,
    GuideRouteOptionDto,
    GuideRuntimeDto,
    GuideSummaryDto,
    GuideTargetOptionDto,
    GuideVersionDto,
    GuideVersionSummaryDto,
} from "@nandobfer/integracoes/guias"

/** Tamanho do painel do guia no computador (px), da integração Guias. */
export interface GuideWindowDto {
    largura: number
    altura: number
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
