import type { AuthEntry } from "@/lib/auth/server"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { companyHomeHref } from "@/features/layout/utils/company-home"
import { hasAdminAccess } from "@/features/layout/navigation"
import { APP_HOME_PATH } from "@/lib/auth/paths"

/**
 * Para onde o início do app (`/inicio`) leva a pessoa.
 * - `login`: sem sessão.
 * - `blocked`: sessão sem perfil ativo; ou, para quem não é administrador, sem nenhuma empresa acessível ou, com
 *   uma empresa só, sem nenhuma tela dela liberada (ir até ela e voltar seria o loop do #225).
 * - `company`: quem não é administrador e tem uma empresa só vai direto à primeira tela permitida dela (o
 *   Dashboard, se liberado).
 * - `hub`: o hub de empresas. O administrador (acessa alguma tela da administração, o mesmo critério do atalho
 *   "Administração") cai sempre nele, com qualquer número de empresas, inclusive nenhuma (estado vazio com
 *   "Criar a primeira empresa"); os demais, com duas ou mais empresas.
 */
export type HomeDestination =
    | { kind: "login" }
    | { kind: "blocked" }
    | { kind: "company"; href: string }
    | { kind: "hub"; href: typeof APP_HOME_PATH }

export function resolveHomeDestination(
    entry: AuthEntry["status"],
    companies: readonly { slug: string }[],
    canAny: (keys: readonly PermissionKey[]) => boolean,
): HomeDestination {
    if (entry === "signed-out") return { kind: "login" }
    if (entry === "no-profile") return { kind: "blocked" }
    if (hasAdminAccess(canAny)) return { kind: "hub", href: APP_HOME_PATH }
    if (companies.length === 1) {
        const href = companyHomeHref(companies[0]!.slug, canAny)
        return href ? { kind: "company", href } : { kind: "blocked" }
    }
    if (companies.length > 1) return { kind: "hub", href: APP_HOME_PATH }
    return { kind: "blocked" }
}

/** Endereço do destino, ou `null` quando a pessoa continua bloqueada. */
export function destinationHref(destination: HomeDestination): string | null {
    if (destination.kind === "company" || destination.kind === "hub") return destination.href
    return null
}
