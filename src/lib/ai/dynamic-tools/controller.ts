import { appendLoaded, markUsed, revalidateLoaded, trimLru } from "./loaded-set"
import { searchTools } from "./search"
import type { DynamicLoadResult, DynamicSearchResult, DynamicStepTools, DynamicToolEntry, DynamicToolsConfig, DynamicTurnMetrics, LoadedTool } from "./types"

/**
 * Estado das ferramentas sob demanda de UM turno. Independente da AI SDK e do agente: quem adota
 *
 * 1. monta o `ToolSet` com TODAS as ferramentas permitidas (schemas preguiçosos) e entrega as entradas aqui;
 * 2. expõe `search`/`load` como as duas meta-ferramentas;
 * 3. passa `prepareStep` ao `streamText` (`activeTools` + `toolOrder`);
 * 4. chama `onToolCalled` em toda execução e grava `snapshot()` no fim do turno, mesmo com erro ou interrupção.
 *
 * Regras: o núcleo (`coreNames`) vem sempre primeiro; as carregadas seguem na ordem de carga; dentro do turno a lista
 * ativa só cresce (cache de prompt); teto e LRU só valem no `snapshot()`, para o turno seguinte.
 */

export interface DynamicToolsControllerOptions {
    /** Todas as ferramentas permitidas neste turno (já filtradas pela política). */
    entries: readonly DynamicToolEntry[]
    /** Ferramentas sempre ativas, na ordem fixa em que vão ao provedor. Precisam existir no `ToolSet`. */
    coreNames: readonly string[]
    /** Conjunto gravado na conversa (revalidado aqui contra `entries`). */
    persisted: readonly LoadedTool[]
    config: DynamicToolsConfig
    /**
     * Pré-condição de ativação, conferida só para quem vai ser ativado (ex.: o schema converte para JSON Schema). A
     * ferramenta recusada não entra: na carga vira `unavailable` (o mesmo tratamento de inexistente) e na busca não é
     * ativada. Assim um schema quebrado nunca chega ao provedor e não derruba a etapa.
     */
    canActivate?: (name: string) => boolean
    now?: () => Date
}

export interface DynamicToolsController {
    search(input: { consulta: string; dominio?: string | null }): DynamicSearchResult
    load(names: readonly string[]): DynamicLoadResult
    /** Para o `prepareStep` da AI SDK: as ativas desta etapa, na ordem estável. */
    prepareStep(): DynamicStepTools
    activeNames(): string[]
    isActive(name: string): boolean
    onToolCalled(name: string): void
    /** Tokens de entrada da etapa encerrada (métrica). */
    recordStepUsage(inputTokens: number | null | undefined): void
    /** Lista para gravar na conversa: teto aplicado pelo LRU. */
    snapshot(): LoadedTool[]
    metrics(): DynamicTurnMetrics
}

export function createDynamicToolsController(options: DynamicToolsControllerOptions): DynamicToolsController {
    const now = options.now ?? (() => new Date())
    const { config } = options
    const core = [...new Set(options.coreNames)]
    const coreSet = new Set(core)
    const loadable = new Map(options.entries.filter((entry) => !coreSet.has(entry.name)).map((entry) => [entry.name, entry]))
    const canActivate = options.canActivate ?? (() => true)
    const revalidated = revalidateLoaded(options.persisted, new Set(loadable.keys()))
    let loaded = revalidated.loaded.filter((item) => canActivate(item.name))
    const dropped = options.persisted.length - loaded.length
    const startCount = loaded.length
    let loadedThisTurn = 0
    let searches = 0
    let loads = 0
    const toolsPerStep: number[] = []
    const tokensPerStep: number[] = []

    const active = () => [...core, ...loaded.map((item) => item.name)]
    const isActive = (name: string) => coreSet.has(name) || loaded.some((item) => item.name === name)

    /** Ativa os nomes (já conferidos) até o limite do turno; devolve os ativados e se o limite cortou algum. */
    const activate = (names: readonly string[]) => {
        const fresh = names.filter((name) => !isActive(name) && canActivate(name))
        const room = Math.max(0, config.maxLoadsPerTurn - loadedThisTurn)
        const accepted = fresh.slice(0, room)
        if (accepted.length) {
            loaded = appendLoaded(loaded, accepted, now())
            loadedThisTurn += accepted.length
        }
        return { accepted, limitReached: fresh.length > accepted.length }
    }

    return {
        search(input) {
            searches++
            const found = searchTools([...options.entries], { consulta: input.consulta, dominio: input.dominio ?? null, limite: config.searchLimit })
            const candidates = found.filter((hit) => loadable.has(hit.name)).slice(0, config.autoLoadOnSearch).map((hit) => hit.name)
            const { limitReached } = activate(candidates)
            return { found, loaded: found.map((hit) => hit.name).filter(isActive), limitReached }
        },
        load(names) {
            loads++
            const unique = [...new Set(names)]
            const unavailable = unique.filter((name) => !coreSet.has(name) && (!loadable.has(name) || (!isActive(name) && !canActivate(name))))
            const known = unique.filter((name) => !unavailable.includes(name))
            const { limitReached } = activate(known)
            return { loaded: known.filter(isActive), unavailable, limitReached }
        },
        prepareStep() {
            const names = active()
            toolsPerStep.push(names.length)
            return { activeTools: names, toolOrder: [...names] }
        },
        activeNames: active,
        isActive,
        onToolCalled(name) {
            if (loaded.some((item) => item.name === name)) loaded = markUsed(loaded, name, now())
        },
        recordStepUsage(inputTokens) {
            tokensPerStep.push(typeof inputTokens === "number" && Number.isFinite(inputTokens) ? inputTokens : 0)
        },
        snapshot: () => trimLru(loaded, config.cap),
        metrics: () => ({
            etapas: Math.max(toolsPerStep.length, tokensPerStep.length),
            ferramentasPorEtapa: [...toolsPerStep],
            tokensEntradaPorEtapa: [...tokensPerStep],
            carregadasNoInicio: startCount,
            carregadasNoTurno: loadedThisTurn,
            buscas: searches,
            cargas: loads,
            descartadasNaRevalidacao: dropped,
        }),
    }
}
