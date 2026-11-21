import { expandPermissions, hasAnyPermission, toRoleLike } from "@nandobfer/perfix"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { isReservedSlug } from "@/lib/companies/reserved-slugs"
import { companyHomeHref } from "@/features/layout/utils/company-home"
import type { CurrentUser, MeCompany } from "@/features/users/types"
import { APP_HOME_PATH } from "@/lib/auth/paths"

type CanAny = (keys: readonly PermissionKey[]) => boolean

/** Slug da empresa da URL atual (`/{slug}/...`), ou `null` fora da área da empresa. */
export function companySlugFromPath(pathname: string | null | undefined): string | null {
    const segment = (pathname ?? "").split("/").filter(Boolean)[0]
    if (!segment || isReservedSlug(segment)) return null
    return segment
}

/** `canAny` do contexto devolvido por `/users/me` (mesma conta do `usePermissions`). */
export function canAnyFromUser(user: Pick<CurrentUser, "cargos"> | null): CanAny {
    if (!user) return () => false
    const effective = expandPermissions(user.cargos.map(toRoleLike).filter((cargo) => cargo.ativo !== false))
    return (keys) => hasAnyPermission(effective, keys)
}

/**
 * Para onde ir depois de iniciar, trocar ou sair da simulação: a primeira tela da empresa atual
 * que o novo contexto acessa (o Dashboard, se liberado); senão o início (`/inicio`), que lista só as
 * empresas acessíveis. Nunca uma tela sem permissão (#225).
 */
export function viewAsDestination(currentSlug: string | null, companies: readonly Pick<MeCompany, "slug">[] | null, canAny: CanAny): string {
    if (currentSlug && companies?.some((company) => company.slug === currentSlug)) return companyHomeHref(currentSlug, canAny) ?? APP_HOME_PATH
    return APP_HOME_PATH
}

/** Rótulo do botão do cabeçalho. */
export function viewAsButtonLabel(state: { label: { alvo: string } } | null): string {
    return state ? `Como ${state.label.alvo}` : "Visualizar como"
}
