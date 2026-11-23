import { hasPermission, isPermissionLeaf, type EffectivePermissions, type PermissionBranchDef, type PermissionNodeDef } from "@nandobfer/perfix"
import { catalog, PERMISSION_TREE, WILDCARD } from "./catalog"

/**
 * Perfis da EMPRESA (ZC-26): o que a árvore de permissões oferece e o que um perfil da empresa pode guardar.
 *
 * - Os módulos "Administração" e "Integrações" nunca aparecem nem são gravados num perfil da empresa (nem com `*`):
 *   eles só valem fora da empresa, então num perfil dela seriam acesso morto e confuso.
 * - Ao criar/editar, a árvore mostra só as folhas que quem edita tem (`effective`); com `*`, todas as demais.
 */

/** Módulos que nunca entram num perfil da empresa. */
export const COMPANY_ROLE_FORBIDDEN_MODULES = ["administracao", "integracoes"] as const

const forbiddenModuleIds = new Set<string>(COMPANY_ROLE_FORBIDDEN_MODULES)

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(
    (PERMISSION_TREE as unknown as readonly PermissionBranchDef[])
        .filter((module) => forbiddenModuleIds.has(module.id))
        .flatMap((module) => catalog.getLeafKeys(module) as string[]),
)

/** A chave pode estar num perfil da empresa (existe no catálogo e não é de módulo proibido; nunca `*`). */
export function isCompanyGrantableKey(key: string): boolean {
    return key !== WILDCARD && catalog.isKnownKey(key) && !FORBIDDEN_KEYS.has(key)
}

/** Chaves de módulo proibido (ou `*`) dentre as pedidas. */
export function forbiddenCompanyKeys(keys: readonly string[]): string[] {
    return [...new Set(keys)].filter((key) => key === WILDCARD || FORBIDDEN_KEYS.has(key))
}

/** Remove das permissões o que um perfil da empresa não pode guardar (módulos proibidos e `*`). Chaves desconhecidas ficam como estão. */
export function stripCompanyForbiddenKeys(keys: readonly string[]): string[] {
    return keys.filter((key) => key !== WILDCARD && !FORBIDDEN_KEYS.has(key))
}

function prune(node: PermissionNodeDef, keep: (key: string) => boolean): PermissionNodeDef | null {
    if (isPermissionLeaf(node)) return keep(node.key) ? node : null
    const children = node.children.map((child) => prune(child, keep)).filter((child): child is PermissionNodeDef => child !== null)
    return children.length > 0 ? { ...node, children } : null
}

/**
 * Árvore para a tela de perfis da empresa. Sem `effective` (modo leitura), só tira os módulos proibidos; com
 * `effective` (criar/editar), tira também as folhas que quem edita não tem e poda os grupos que ficaram vazios.
 */
export function companyRoleTree(effective?: EffectivePermissions | ReadonlySet<string>): PermissionBranchDef[] {
    const keep = (key: string) => !FORBIDDEN_KEYS.has(key) && (!effective || hasPermission(effective as EffectivePermissions, key))
    return (PERMISSION_TREE as unknown as readonly PermissionBranchDef[])
        .filter((module) => !forbiddenModuleIds.has(module.id))
        .map((module) => prune(module, keep))
        .filter((module): module is PermissionBranchDef => module !== null && !isPermissionLeaf(module))
}

/** Chaves do perfil que NÃO aparecem na árvore de quem edita (são mantidas ao salvar, P3). */
export function hiddenCompanyRoleKeys(roleKeys: readonly string[], effective: EffectivePermissions | ReadonlySet<string>): string[] {
    return roleKeys.filter((key) => isCompanyGrantableKey(key) && !hasPermission(effective as EffectivePermissions, key))
}
