import { AsyncLocalStorage } from "node:async_hooks"

/**
 * Quem chama pelo MCP (ZC-19): o dono do token pessoal. A rota `/api/mcp` autentica o token e executa cada
 * ferramenta dentro do `run`; `loadRealAuthContext` passa a ler o perfil deste `authId` (em vez da sessão do
 * navegador, sem "visualizar como"), e `recordAudit`/`loggerFor` gravam a origem `mcp` com o id do token.
 */
export interface TokenPrincipal {
    authId: string
    userId: string
    tokenId: string
    prefixo: string
    /** Ferramenta MCP em execução (vazia fora de `tools/call`). */
    ferramenta?: string
}

/** Marcador de origem gravado na auditoria e nos logs das ações feitas pelo MCP. */
export interface AuditOrigin {
    canal: "mcp"
    tokenId: string
    tokenPrefixo: string
    ferramenta?: string
}

const storage = new AsyncLocalStorage<TokenPrincipal | null>()

export function runWithTokenPrincipal<T>(principal: TokenPrincipal | null, fn: () => T): T {
    return storage.run(principal, fn)
}

export function currentTokenPrincipal(): TokenPrincipal | null {
    return storage.getStore() ?? null
}

export function currentAuditOrigin(): AuditOrigin | null {
    const principal = currentTokenPrincipal()
    if (!principal) return null
    return { canal: "mcp", tokenId: principal.tokenId, tokenPrefixo: principal.prefixo, ...(principal.ferramenta ? { ferramenta: principal.ferramenta } : {}) }
}
