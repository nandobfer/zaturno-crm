import { buildCompanyContext, buildSubjectAuthContext } from "@/lib/auth/context"
import { loadViewAsTarget } from "@/lib/auth/view-as"
import type { PermissionKey } from "@/lib/permissions/catalog"

/**
 * Filiais em que o usuário pode RECEBER conversas: `null` = não elegível em nenhuma; `"global"` =
 * todas (inclusive conversas sem filial); senão, a lista das filiais do escopo `filial`.
 */
export type SellerScope = null | "global" | string[]

/**
 * Vendedor ELEGÍVEL para receber uma conversa: perfil ativo (não pendente nem
 * desativado), acesso à empresa (vínculo, ou nenhum cargo restringe `empresa`), a filial da
 * conversa dentro do escopo `filial` de `conversations.view` e a permissão `conversations.take`.
 * Cargos e vínculos vêm da atribuição (`users.atribuicao`, cache curto de `loadViewAsTarget`).
 */
export async function eligibleSellerScope(companyId: string, userId: string | null | undefined): Promise<SellerScope> {
    return receivingScope(companyId, userId, { receber: "conversations.take", ver: "conversations.view" })
}

/** Mesma regra para qualquer item distribuído: perfil ativo, acesso à empresa e as permissões de receber e de ver. */
export async function receivingScope(companyId: string, userId: string | null | undefined, permissoes: { receber: PermissionKey; ver: PermissionKey }): Promise<SellerScope> {
    if (!userId) return null
    const target = await loadViewAsTarget(userId)
    if (!target?.ativo) return null
    const auth = buildSubjectAuthContext({ id: target.id, nome: target.nome, roles: target.roles, links: target.extra ?? [] })
    if (!auth.can(permissoes.receber)) return null
    const ctx = buildCompanyContext(auth, { id: companyId, slug: "", nome: "", cores: { primaria: "" }, logoKey: null })
    if (!ctx) return null
    const scope = await ctx.scope(permissoes.ver)
    if (!scope.allowed) return null
    const filial = scope.dimensions.filial
    if (!filial || filial.kind === "global") return "global"
    return filial.values.map(String)
}

/** O escopo cobre a filial (conversa sem filial só para quem tem escopo global)? */
export function scopeCoversBranch(scope: SellerScope, filialId: string | null): boolean {
    if (scope === null) return false
    if (scope === "global") return true
    return filialId !== null && scope.includes(filialId)
}

export async function isEligibleSeller(companyId: string, userId: string | null | undefined, filialId: string | null): Promise<boolean> {
    return scopeCoversBranch(await eligibleSellerScope(companyId, userId), filialId)
}
