import type { RoleLike } from "@nandobfer/perfix"
import type { CompanyLink } from "./assignment"
import { getRolesByIds, type CrmRoleLike } from "./access"

/** Vínculo com os perfis da empresa já carregados (só os ativos). */
export type CompanyLinkWithRoles<T extends CompanyLink = CompanyLink> = T & { roles: RoleLike[] }

/**
 * Carrega, numa consulta só, os perfis por empresa (ZC-17) de cada vínculo. Perfil inativo ou excluído
 * fica de fora; vínculo sem perfil ativo volta com `roles: []` (valem os perfis globais). Perfil que pertence a
 * OUTRA empresa (ZC-26) nunca vale no vínculo: só os globais e os da própria empresa do vínculo.
 */
export async function withCompanyRoles<T extends CompanyLink>(links: readonly T[]): Promise<CompanyLinkWithRoles<T>[]> {
    const ids = [...new Set(links.flatMap((link) => link.cargos ?? []))]
    const byId = new Map((ids.length ? await getRolesByIds(ids) : []).filter((role) => role.ativo !== false).map((role) => [role.id, role]))
    return links.map((link) => ({
        ...link,
        roles: (link.cargos ?? [])
            .map((id) => byId.get(id))
            .filter((role): role is CrmRoleLike => Boolean(role) && (!role!.companyId || role!.companyId === String(link.companyId))) as RoleLike[],
    }))
}
