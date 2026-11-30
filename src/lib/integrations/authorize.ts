import type { IntegrationDefinition } from "@nandobfer/integracoes"
import type { IntegrationAction, IntegrationPermissionCheck } from "@nandobfer/integracoes/server"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { authErrorResponse, getAuthContext, isAuthorizationError, requireAnyPermission, type AuthContext } from "@/lib/auth/server"
import { assertTermsAccepted } from "@/lib/auth/terms"
import { assertCompanySetupDone } from "@/lib/auth/company-setup"
import { getIntegrationDef, INTEGRATION_VIEW_KEYS, type IntegrationDef, type IntegrationPermissionKeys } from "./catalog"

/**
 * Autorização da central de integrações do CRM (ZC-71), pelo Perfix. Ordem do CRM: autenticação → aceite dos termos e
 * empresa pendente → permissão. Ver, testar e ver os logs exigem `permissions.view`; editar e revelar um campo privado,
 * `permissions.edit`; explorar, `permissions.explore` (sem a chave, ninguém explora); rodar uma rotina,
 * `integrations.crons.run`. Sem ver a integração, o detalhe responde 404 (a tela mostra a página genérica).
 */

/** Rodar uma rotina agora ("Executar agora"). */
export const CRON_RUN_PERMISSION: PermissionKey = "integrations.crons.run"

/**
 * Chaves da integração. As filhas criadas em tempo de execução (provedores de IA customizados, `ai_custom_<slug>`,
 * ZC-75) não declaram chaves: valem as da mãe ("Provedores de IA"). Sem chave alguma, ninguém pode.
 */
export function permissionsOf(def: { permissions?: Partial<IntegrationPermissionKeys> | null; parent?: string }): Partial<IntegrationPermissionKeys> | null {
    if (def.permissions) return def.permissions
    return (def.parent && getIntegrationDef(def.parent)?.permissions) || null
}

/** Chave do Perfix exigida pela ação na integração (`null`: ninguém pode). */
export function permissionFor(action: IntegrationAction, def: { permissions?: Partial<IntegrationPermissionKeys> | null; parent?: string }): PermissionKey | null {
    const permissions = permissionsOf(def)
    if (!permissions) return action === "run" ? CRON_RUN_PERMISSION : null
    switch (action) {
        case "view":
        case "test":
        case "logs":
            return permissions.view ?? null
        case "edit":
        case "reveal":
            return permissions.edit ?? null
        case "explore":
            return permissions.explore ?? null
        case "run":
            return CRON_RUN_PERMISSION
    }
}

/** A pessoa pode fazer a ação na integração? */
export function canOnIntegration(ctx: Pick<AuthContext, "can">, action: IntegrationAction, def: IntegrationDefinition): boolean {
    const key = permissionFor(action, def as unknown as Pick<IntegrationDef, "permissions" | "parent">)
    return key !== null && ctx.can(key)
}

const forbidden = () => Response.json({ success: false, error: "Acesso restrito: permissão insuficiente", code: "FORBIDDEN" }, { status: 403 })
const notFound = () => Response.json({ success: false, error: "Não encontrado", code: "NOT_FOUND" }, { status: 404 })

/** Quem age na requisição (o perfil é relido a cada requisição), ou a recusa 401/403/404. */
export async function authorizeIntegrationRequest(_request: Request, action: IntegrationAction, def: IntegrationDefinition | null) {
    try {
        // A lista e as rotas sem dona exigem ver alguma integração.
        if (!def) {
            const ctx = await requireAnyPermission(INTEGRATION_VIEW_KEYS)
            return { id: ctx.authId }
        }
        const ctx = await getAuthContext()
        await assertTermsAccepted(ctx)
        assertCompanySetupDone(ctx)
        if (canOnIntegration(ctx, action, def)) return { id: ctx.authId }
        // Sem ver a integração, ela "não existe" para a pessoa.
        return action === "view" && !canOnIntegration(ctx, "view", def) ? notFound() : forbidden()
    } catch (error) {
        if (isAuthorizationError(error)) return authErrorResponse(error, "api")
        throw error
    }
}

/** O que a pessoa pode fazer em cada integração (lista filtrada e `capabilities` do detalhe). */
export async function integrationPermissions(): Promise<IntegrationPermissionCheck> {
    const ctx = await getAuthContext()
    return (action, def) => canOnIntegration(ctx, action, def)
}

