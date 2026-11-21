import { AuthorizationError, requirePermission, type AuthContext } from "@/lib/auth/server"
import { getIntegrationDef, type IntegrationId } from "@/lib/integrations/catalog"

/** Explorar exige visualizar a integração E a permissão `integrations.<id>.explore`. */
export async function requireExplorePermission(id: IntegrationId): Promise<AuthContext> {
    const def = getIntegrationDef(id)
    const ctx = await requirePermission(def.viewKey)
    if (!def.exploreKey || !ctx.can(def.exploreKey)) {
        throw new AuthorizationError(403, "Acesso restrito: permissão insuficiente para explorar a API", def.exploreKey ? [def.exploreKey] : [])
    }
    return ctx
}
