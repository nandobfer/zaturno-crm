/**
 * Escopos de dados do CRM (dimensões definidas pela aplicação para `@nandobfer/perfix`).
 *
 * - `empresa`: empresas vinculadas ao usuário. Não entra nos grupos do catálogo (não filtra
 *   dados): controla o ACESSO à empresa. Perfil sem essa restrição acessa todas as empresas
 *   ativas, sem vínculo (ver `resolveCompanyAccess`).
 * - `filial`: filiais vinculadas ao usuário NA EMPRESA acessada (nunca atravessa empresas).
 *   Registros sem filial ficam de fora quando o escopo é restrito.
 * - `carteira`: itens de que o usuário é responsável + itens sem responsável (`null`) + os dos
 *   titulares que ele cobre numa cobertura temporária ativa (issue #88).
 *
 * Todos `restrictive`: basta um cargo ativo restringir. Escopo restrito sem valores = nada.
 * `filial` depende de `empresa` (filiais são vínculos dentro de uma empresa): perfil que
 * restringe `filial` precisa restringir `empresa` (`SCOPE_DEPENDENCIES`).
 */

import { defineScopes, type ScopeResolvers, type ScopeValue } from "@nandobfer/perfix"

export const scopes = defineScopes({
    empresa: {
        label: "Empresa",
        description: "Acessa apenas as empresas vinculadas ao usuário",
        combine: "restrictive",
    },
    filial: {
        label: "Filial",
        description: "Vê apenas dados das filiais vinculadas ao usuário na empresa",
        combine: "restrictive",
    },
    carteira: {
        label: "Carteira",
        description: "Vê apenas itens próprios e itens sem responsável",
        combine: "restrictive",
    },
})

export type ScopeName = (typeof scopes.names)[number]

export const SCOPE_NAMES = scopes.names

/** Escopo → escopo que ele exige marcado no mesmo perfil. */
export const SCOPE_DEPENDENCIES: Partial<Record<ScopeName, ScopeName>> = {
    filial: "empresa",
}

/** Escopos cuja dependência não está marcada (vazio = combinação válida). */
export function missingScopeDependencies(escopos: readonly string[]): ScopeName[] {
    const set = new Set(escopos)
    return SCOPE_NAMES.filter((name) => {
        const required = SCOPE_DEPENDENCIES[name]
        return set.has(name) && required !== undefined && !set.has(required)
    })
}

/**
 * Aplica as dependências: tira os escopos cujo requisito não está marcado. Usado pelo
 * seletor ao desmarcar `empresa` (leva `filial` junto).
 */
export function enforceScopeDependencies(escopos: readonly string[]): ScopeName[] {
    const missing = new Set<string>(missingScopeDependencies(escopos))
    return scopes.sanitize(escopos.filter((name) => !missing.has(name)))
}

/** Contexto para resolver os valores dos escopos (empresa acessada + usuário). */
export interface ScopeContext {
    userId: string
    /** Empresas vinculadas ao usuário. */
    companyIds: readonly string[]
    /** Filiais do vínculo do usuário na empresa acessada. */
    filialIds: readonly string[]
    /** Titulares cobertos hoje pelo usuário (cobertura temporária da carteira, issue #88). */
    coberturaTitularIds?: readonly string[]
}

export const scopeResolvers: ScopeResolvers<ScopeName, ScopeContext> = {
    empresa: (ctx) => [...ctx.companyIds],
    filial: (ctx) => [...ctx.filialIds],
    carteira: (ctx): ScopeValue[] => [ctx.userId, ...(ctx.coberturaTitularIds ?? []), null],
}
