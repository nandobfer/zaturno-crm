import type { PerfixServerOptions } from "@nandobfer/integracoes/perfix/server"
import { DomainError } from "@/lib/auth/company-route"
import { ALL_PERMISSION_KEYS } from "@/lib/permissions/catalog"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import { PERFIX_USER_AGENT } from "../constants"
import { listCompanyRolesOverview, listGlobalRolesOverview, listPerfixCompanies, perfixScopes } from "./status"

/**
 * Injeções do CRM no módulo `@nandobfer/integracoes/perfix` (ZC-71): o catálogo de chaves, os escopos (`empresa`,
 * `filial`, `carteira`), os perfis globais e os de cada empresa (grupo = empresa), o perfil padrão dos novos usuários
 * (`auth_settings`, com as regras de cadastro do CRM) e a identidade nas consultas ao GitHub.
 */

const NO_TERMS_REASON = "Publique os termos de uso e a política de privacidade na integração Termos e privacidade para abrir os novos cadastros."

/** Empresas que a pessoa alcança (`all`: todas; vinculada: só as dela). */
async function reachableCompanyIds(): Promise<Set<string> | "all"> {
    const { getAuthContext } = await import("@/lib/auth/server")
    const auth = await getAuthContext()
    return auth.companyAccess === "all" ? "all" : new Set(auth.companyIds)
}

export const PERFIX_MODULE_OPTIONS: PerfixServerOptions = {
    permissionCount: () => ALL_PERMISSION_KEYS.length,
    scopes: perfixScopes,
    roles: listGlobalRolesOverview,
    async groups() {
        const [companies, reachable] = await Promise.all([listPerfixCompanies(), reachableCompanyIds()])
        return reachable === "all" ? companies : companies.filter((item) => reachable.has(item.id))
    },
    async groupRoles(companyId) {
        const reachable = await reachableCompanyIds()
        // Empresa fora do alcance é a mesma 404 da inexistente.
        if (reachable !== "all" && !reachable.has(companyId)) throw new DomainError(404, "Não encontrado", "NOT_FOUND")
        return listCompanyRolesOverview(companyId)
    },
    signupSettings: {
        async read() {
            const { getSignupSettings } = await import("@/features/auth/services/signup-settings")
            const settings = await getSignupSettings()
            return {
                defaultRoleId: settings.defaultRoleId,
                version: settings.version,
                roleOptions: settings.roleOptions.map((role) => ({ id: role.id, nome: role.nome })),
                closedReason: settings.termosPublicados ? null : NO_TERMS_REASON,
            }
        },
        async update(input) {
            const [{ updateSignupSettings }, { getAuthContext }] = await Promise.all([import("@/features/auth/services/signup-settings"), import("@/lib/auth/server")])
            return updateSignupSettings(input, await getAuthContext())
        },
    },
    isAdministrator: (role) => role.slug === ADMIN_ROLE_SLUG && role.ativo && role.acessoTotal,
    userAgent: PERFIX_USER_AGENT,
}
