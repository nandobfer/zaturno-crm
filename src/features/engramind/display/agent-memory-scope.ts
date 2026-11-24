/**
 * Escopos dos universos de memórias do CRM (ZC-36; módulo PURO: tela e servidor). Cada universo fala com um proxy
 * que carrega o escopo no caminho; o servidor resolve a empresa, a sessão e as permissões e monta os canais — o
 * navegador nunca escolhe canais.
 *
 * - Administração (`/api/ai/agent-memory/<escopo>/...`): `vendedor` (global do Agente Vendedor),
 *   `assistente/global`, `assistente/empresa/<companyId>` e `assistente/usuario/<userId>`.
 * - Empresa (`/api/<slug>/agent-memory/<escopo>/...`): `empresa`, `cliente/<clientId>` (todos os contatos do
 *   cliente) e `conversa/<conversationId>` (o contato da conversa).
 */

export type AdminMemoryScope = { kind: "vendedor" } | { kind: "assistente-global" } | { kind: "assistente-empresa"; companyId: string } | { kind: "assistente-usuario"; userId: string }

export type CompanyMemoryScope = { kind: "empresa" } | { kind: "cliente"; clientId: string } | { kind: "conversa"; conversationId: string }

export type AgentMemoryScopeRef = { area: "admin"; scope: AdminMemoryScope } | { area: "empresa"; slug: string; scope: CompanyMemoryScope }

const OBJECT_ID = /^[a-f0-9]{24}$/i

export const AGENT_MEMORY_SEGMENT = "agent-memory"

/** Caminho do proxy do escopo (sem o `/api`, como o axios do projeto). */
export function agentMemoryBasePath(ref: AgentMemoryScopeRef): string {
    if (ref.area === "admin") {
        const scope = ref.scope
        const tail =
            scope.kind === "vendedor"
                ? "vendedor"
                : scope.kind === "assistente-global"
                  ? "assistente/global"
                  : scope.kind === "assistente-empresa"
                    ? `assistente/empresa/${scope.companyId}`
                    : `assistente/usuario/${scope.userId}`
        return `/ai/${AGENT_MEMORY_SEGMENT}/${tail}`
    }
    const scope = ref.scope
    const tail = scope.kind === "empresa" ? "empresa" : scope.kind === "cliente" ? `cliente/${scope.clientId}` : `conversa/${scope.conversationId}`
    return `/${encodeURIComponent(ref.slug)}/${AGENT_MEMORY_SEGMENT}/${tail}`
}

/** Chave estável do escopo (um `QueryClient` por chave). */
export const agentMemoryScopeKey = (ref: AgentMemoryScopeRef): string => agentMemoryBasePath(ref)

/** Segmentos depois de `/api/ai/agent-memory/` → escopo + o resto (a rota do Engramind). */
export function parseAdminScope(segments: readonly string[]): { scope: AdminMemoryScope; rest: string[] } | null {
    const [first, second, third] = segments
    if (first === "vendedor") return { scope: { kind: "vendedor" }, rest: segments.slice(1) }
    if (first !== "assistente") return null
    if (second === "global") return { scope: { kind: "assistente-global" }, rest: segments.slice(2) }
    if ((second === "empresa" || second === "usuario") && third && OBJECT_ID.test(third)) {
        const id = third.toLowerCase()
        return { scope: second === "empresa" ? { kind: "assistente-empresa", companyId: id } : { kind: "assistente-usuario", userId: id }, rest: segments.slice(3) }
    }
    return null
}

/** Segmentos depois de `/api/<slug>/agent-memory/` → escopo + o resto. */
export function parseCompanyScope(segments: readonly string[]): { scope: CompanyMemoryScope; rest: string[] } | null {
    const [first, second] = segments
    if (first === "empresa") return { scope: { kind: "empresa" }, rest: segments.slice(1) }
    if ((first === "cliente" || first === "conversa") && second && OBJECT_ID.test(second)) {
        const id = second.toLowerCase()
        return { scope: first === "cliente" ? { kind: "cliente", clientId: id } : { kind: "conversa", conversationId: id }, rest: segments.slice(2) }
    }
    return null
}
