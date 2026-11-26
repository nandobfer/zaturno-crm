import type { PermissionKey } from "@/lib/permissions/catalog"
import { COMPANY_NAV, CLASSIFICADOR_NAV_SECTION } from "../navigation"
import type { NavItemDef } from "../types"
import { APP_HOME_PATH } from "@/lib/auth/paths"

type CanAny = (keys: readonly PermissionKey[]) => boolean

const DASHBOARD_PATH = "/dashboard"

/** Depende de recurso ligado na empresa (Estoque, Visitas, Agente Classificador). */
const dependsOnFeature = (item: NavItemDef, sectionId: string) => Boolean(item.feature) || sectionId === CLASSIFICADOR_NAV_SECTION

/**
 * Telas candidatas a "início" da empresa: o Dashboard primeiro, depois o menu na ordem e, por
 * último, as que dependem de recurso ligado na empresa — podem estar desligadas, mas um perfil
 * que só acessa elas ainda tem por onde entrar no CRM (essas telas não redirecionam).
 */
const CANDIDATES = (() => {
    const entries = COMPANY_NAV.flatMap((section) => section.items.map((item) => ({ item, feature: dependsOnFeature(item, section.id) })))
    const regular = entries.filter((entry) => !entry.feature).map((entry) => entry.item)
    const withFeature = entries.filter((entry) => entry.feature).map((entry) => entry.item)
    const dashboard = regular.filter((item) => item.href === DASHBOARD_PATH)
    return [...dashboard, ...regular.filter((item) => item.href !== DASHBOARD_PATH), ...withFeature]
})()

/** Primeira tela da empresa que o perfil acessa (sem o slug: `/dashboard`, `/meu-dia`…), ou `null`. */
export function companyHomePath(canAny: CanAny): string | null {
    return CANDIDATES.find((item) => !item.requires || canAny(item.requires))?.href ?? null
}

/** Endereço completo da primeira tela permitida da empresa, ou `null` sem nenhuma. */
export function companyHomeHref(slug: string, canAny: CanAny): string | null {
    const path = companyHomePath(canAny)
    return path ? `/${slug}${path}` : null
}

/**
 * Destino seguro de "Retornar para a Home": nunca a tela atual (seria o loop do #225). Sem outra
 * tela permitida, o início (`/inicio`), que mostra o aviso na própria raiz da empresa sem redirecionar.
 */
export function safeHomeHref(candidate: string | null, pathname: string): string {
    if (!candidate || candidate === pathname) return APP_HOME_PATH
    return candidate
}
