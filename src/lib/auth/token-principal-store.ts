import { AsyncLocalStorage } from "node:async_hooks"

/**
 * Quem chama em nome de uma pessoa por um agente: o dono do token pessoal no MCP (ZC-19) ou a pessoa que conversa
 * com o Agente Assistente (ZC-20). Dentro do `run`, `loadRealAuthContext` lê o perfil deste `authId` (em vez da
 * sessão do navegador, sem "visualizar como"), e `recordAudit`/`loggerFor` gravam a origem com o canal.
 */
interface PrincipalBase {
    authId: string
    userId: string
    /** Ferramenta em execução (vazia fora de uma chamada de ferramenta). */
    ferramenta?: string
}

export interface McpTokenPrincipal extends PrincipalBase {
    canal?: "mcp"
    tokenId: string
    prefixo: string
}

export interface AssistantPrincipal extends PrincipalBase {
    canal: "assistente"
    /** Sessão de conversa do Agente Assistente. */
    sessaoId: string
}

export type TokenPrincipal = McpTokenPrincipal | AssistantPrincipal

/** Marcador de origem gravado na auditoria e nos logs das ações feitas por um agente. */
export type AuditOrigin =
    | { canal: "mcp"; tokenId: string; tokenPrefixo: string; ferramenta?: string }
    | { canal: "assistente"; sessaoId: string; ferramenta?: string }

const storage = new AsyncLocalStorage<TokenPrincipal | null>()

export function runWithTokenPrincipal<T>(principal: TokenPrincipal | null, fn: () => T): T {
    return storage.run(principal, fn)
}

/** Alias semântico para o Agente Assistente. */
export const runWithAgentPrincipal = runWithTokenPrincipal

export function currentTokenPrincipal(): TokenPrincipal | null {
    return storage.getStore() ?? null
}

export const isAssistantPrincipal = (principal: TokenPrincipal | null): principal is AssistantPrincipal => principal?.canal === "assistente"

export function currentAuditOrigin(): AuditOrigin | null {
    const principal = currentTokenPrincipal()
    if (!principal) return null
    const ferramenta = principal.ferramenta ? { ferramenta: principal.ferramenta } : {}
    if (isAssistantPrincipal(principal)) return { canal: "assistente", sessaoId: principal.sessaoId, ...ferramenta }
    return { canal: "mcp", tokenId: principal.tokenId, tokenPrefixo: principal.prefixo, ...ferramenta }
}
