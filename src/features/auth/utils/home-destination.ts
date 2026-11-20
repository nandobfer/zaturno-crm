import type { AuthEntry } from "@/lib/auth/server"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { companyHomeHref } from "@/features/layout/utils/company-home"

/**
 * Para onde o início (`/`) leva a pessoa.
 * - `login`: sem sessão.
 * - `blocked`: sessão sem perfil ativo, sem nenhuma empresa acessível ou, com uma empresa só, sem
 *   nenhuma tela dela liberada (ir até ela e voltar seria o loop do #225).
 * - `company`: uma empresa só, vai direto à primeira tela permitida dela (o Dashboard, se liberado).
 * - `hub`: duas ou mais empresas, tela de escolha de empresa.
 */
export type HomeDestination =
    | { kind: "login" }
    | { kind: "blocked" }
    | { kind: "company"; href: string }
    | { kind: "hub"; href: "/" }

export function resolveHomeDestination(
    entry: AuthEntry["status"],
    companies: readonly { slug: string }[],
    canAny: (keys: readonly PermissionKey[]) => boolean,
): HomeDestination {
    if (entry === "signed-out") return { kind: "login" }
    if (entry === "no-profile") return { kind: "blocked" }
    if (companies.length === 1) {
        const href = companyHomeHref(companies[0]!.slug, canAny)
        return href ? { kind: "company", href } : { kind: "blocked" }
    }
    if (companies.length > 1) return { kind: "hub", href: "/" }
    return { kind: "blocked" }
}

/** Endereço do destino, ou `null` quando a pessoa continua bloqueada. */
export function destinationHref(destination: HomeDestination): string | null {
    if (destination.kind === "company" || destination.kind === "hub") return destination.href
    return null
}
