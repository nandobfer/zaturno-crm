import { searchEngineDef, type SearchEngineId } from "./registry"
import type { WebContentsQuery, WebSearchEngine, WebSearchFailureKind, WebSearchOutcome, WebSearchQuery } from "./types"

/**
 * Lista ordenada de motores de busca (ZC-85): o principal e depois as reservas, como o fallback dos provedores de IA.
 *
 * - Numa mesma chamada, o motor que falha ou está indisponível passa a vez ao próximo da lista na hora.
 * - Indisponível (sem configuração, Nativo sem ferramenta ou recusado) fica pulado até `resetAttempt()` — chamado na
 *   troca de modelo do turno, porque o novo provedor pode ter busca nativa. Busca e leitura pulam em separado.
 * - Falha passageira (`erro`) vale só para aquela chamada.
 * - Todos falharam: `{ ok: false }` (o turno conta a falha e termina "sem resultado" se nenhuma busca deu certo).
 */
export interface EngineChain extends WebSearchEngine {
    resetAttempt(): void
}

export interface EngineChainDeps {
    engineOf: (id: SearchEngineId) => WebSearchEngine
    /** O motor tem o que precisa para rodar (a chave da integração); o Nativo não depende de integração. */
    isConfigured: (id: SearchEngineId) => Promise<boolean>
}

type Operation = "search" | "contents"

export function createEngineChain(ids: readonly SearchEngineId[], deps: EngineChainDeps): EngineChain {
    const order = [...new Set(ids)]
    const skipped: Record<Operation, Set<SearchEngineId>> = { search: new Set(), contents: new Set() }

    async function run<T>(operation: Operation, call: (engine: WebSearchEngine) => Promise<WebSearchOutcome<T>>): Promise<WebSearchOutcome<T>> {
        const startedAt = Date.now()
        let lastError = "Nenhum motor de busca disponível"
        let lastKind: WebSearchFailureKind = "indisponivel"
        for (const id of order) {
            if (skipped[operation].has(id)) continue
            const def = searchEngineDef(id)
            if (def.integrationId && !(await deps.isConfigured(id).catch(() => false))) {
                skipped[operation].add(id)
                lastError = `${def.label} não está configurado`
                continue
            }
            const result = await call(deps.engineOf(id)).catch((error: unknown): WebSearchOutcome<T> => ({ ok: false, error: error instanceof Error ? error.message : "Falha do motor", durationMs: 0, tipo: "erro" }))
            if (result.ok) return { ...result, motor: def.label }
            const kind = result.tipo ?? "erro"
            if (kind === "indisponivel") skipped[operation].add(id)
            lastError = result.error
            lastKind = kind
        }
        return { ok: false, error: lastError, durationMs: Date.now() - startedAt, tipo: lastKind }
    }

    return {
        search: (query: WebSearchQuery) => run("search", (engine) => engine.search(query)),
        contents: (query: WebContentsQuery) => run("contents", (engine) => engine.contents(query)),
        resetAttempt() {
            skipped.search.clear()
            skipped.contents.clear()
        },
    }
}
