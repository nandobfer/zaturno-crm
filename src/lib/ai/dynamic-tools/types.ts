/**
 * Ferramentas sob demanda para agentes (ZC-88) — tipos públicos do núcleo genérico.
 *
 * Este diretório é PURO e independente de qualquer agente: não importa `features/*`, Mongoose nem o registro de
 * ferramentas do app. Quem adota recebe daqui o estado do turno (o que está ativo, busca, carga, teto/LRU e métricas)
 * e continua dono da política (quem pode usar o quê), da execução e da persistência. Guia completo:
 * `aicontext/use-para-ferramentas-dinamicas-de-agentes.md`.
 */

export type DynamicToolRisk = "read" | "write" | "destructive"

/**
 * Uma ferramenta que o agente PODE usar neste turno, sem schema. Contrato: a lista de entradas entregue ao núcleo já
 * vem filtrada pela política (perfil, desligadas, servidores externos liberados). O núcleo nunca vê o que a pessoa não
 * pode usar, então não tem como listar, revelar nem ativar.
 */
export interface DynamicToolEntry {
    /** Nome exato da ferramenta no `ToolSet` do turno. */
    name: string
    /** Título humano curto. */
    title: string
    /** Uma linha sobre o que a ferramenta faz (sem schema, sem exemplo de entrada). É o que a busca devolve. */
    summary: string
    /** Descrição completa: só indexada pela busca (termos depois da primeira frase), nunca devolvida ao modelo. */
    description?: string
    /** Domínio (agrupamento) da ferramenta: `clientes`, `campanhas`, `mcp:<slug>`… */
    domain: string
    /** Rótulo humano do domínio (entra na busca). */
    domainLabel: string
    risk: DynamicToolRisk
}

/** Linha do catálogo compacto do prompt: só domínio, uma linha e a quantidade (nada de nomes de ferramentas). */
export interface DynamicDomain {
    id: string
    label: string
    summary: string
    /** Quantas ferramentas deste domínio a pessoa pode usar. */
    count: number
}

/**
 * Ferramenta carregada numa conversa (persistida entre turnos). A ORDEM do array é a ordem de carga e é a ordem em que
 * as ferramentas vão ao provedor: nunca reordene (cache de prompt). `lastUsedAt` só serve ao descarte (LRU).
 */
export interface LoadedTool {
    name: string
    lastUsedAt: Date
}

export interface DynamicToolsConfig {
    /** Teto do conjunto persistido na conversa; o excesso sai pelo LRU ao gravar (nunca no meio do turno). */
    cap: number
    /** Quantas ferramentas novas podem ser carregadas num turno (busca + carga somadas). */
    maxLoadsPerTurn: number
    /** Resultados devolvidos por busca. */
    searchLimit: number
    /** Quantos dos primeiros resultados a busca já deixa ativos (0 = a busca só lista). */
    autoLoadOnSearch: number
}

/** Resultado de busca entregue ao modelo: nunca leva schema. */
export interface DynamicSearchHit {
    name: string
    title: string
    summary: string
    risk: DynamicToolRisk
}

export interface DynamicSearchResult {
    found: DynamicSearchHit[]
    /** Ativadas por esta busca (passam a valer na próxima etapa). */
    loaded: string[]
    /** O limite de cargas do turno impediu ativar algum resultado. */
    limitReached: boolean
}

export interface DynamicLoadResult {
    /** Ativas a partir da próxima etapa (inclui as que já estavam ativas). */
    loaded: string[]
    /**
     * Nomes recusados. Inexistente, desligado, fora do perfil ou de servidor não liberado: TODOS caem aqui, com o mesmo
     * tratamento, para não revelar se a ferramenta existe.
     */
    unavailable: string[]
    limitReached: boolean
}

/** O que o `prepareStep` da AI SDK devolve a cada etapa. */
export interface DynamicStepTools {
    activeTools: string[]
    toolOrder: string[]
}

/** Contagens do turno (só números: nunca nomes, entradas ou saídas). */
export interface DynamicTurnMetrics {
    etapas: number
    ferramentasPorEtapa: number[]
    tokensEntradaPorEtapa: number[]
    carregadasNoInicio: number
    carregadasNoTurno: number
    buscas: number
    cargas: number
    descartadasNaRevalidacao: number
}
