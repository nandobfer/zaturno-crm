import type { PermissionKey } from "@/lib/permissions/catalog"
import { INTEGRATION_ROUTE_REQUIREMENTS } from "@/lib/integrations/catalog"
import { ADMIN_NAV_ITEMS, COMPANY_NAV_ITEMS } from "../navigation"

/**
 * Qual permissão uma ROTA exige (UX, não segurança — a API sempre revalida). A regra vem da
 * própria navegação, para o menu e a tela nunca divergirem. Prefixo mais longo vence.
 *
 * Rotas da empresa (`/{slug}/...`) são avaliadas sem o slug.
 */

const ADMIN_TABLE = new Map<string, readonly PermissionKey[]>([
    ...ADMIN_NAV_ITEMS.filter((item) => item.requires).map((item) => [item.href, item.requires!] as const),
    ...Object.entries(INTEGRATION_ROUTE_REQUIREMENTS),
    // Criar perfil exige edição; ver/editar um perfil existente cai no prefixo `/administracao/perfis` (roles.view).
    ["/administracao/perfis/novo", ["roles.edit"]],
    ["/administracao/usuarios/cadastrar-em-lote", ["users.invite_batch"]],
])

const COMPANY_TABLE = new Map<string, readonly PermissionKey[]>([
    ...COMPANY_NAV_ITEMS.filter((item) => item.requires).map((item) => [item.href, item.requires!] as const),
    // Criar perfil da empresa exige edição; ver/editar um existente cai no prefixo `/perfis` (company.roles.view).
    ["/perfis/novo", ["company.roles.edit"]],
])

function longestMatch(table: Map<string, readonly PermissionKey[]>, pathname: string): readonly PermissionKey[] | null {
    let best: readonly PermissionKey[] | null = null
    let size = -1
    for (const [href, requires] of table) {
        if ((pathname === href || pathname.startsWith(`${href}/`)) && href.length > size) {
            best = requires
            size = href.length
        }
    }
    return best
}

/** Caminho da empresa sem o slug (`/acme/funil/x` → `/funil/x`). */
export function stripCompanySlug(pathname: string): string {
    const rest = pathname.split("/").slice(2).join("/")
    return `/${rest}`
}

/** Área da casca: administração global, empresa (`/{slug}`), tela de seleção de empresa (`/`) ou Aprender (`/aprender`). */
export type ShellArea = "admin" | "company" | "hub" | "learning"

export function requiresForPath(pathname: string, area: ShellArea): readonly PermissionKey[] | null {
    // A seleção de empresa não exige permissão: lista só as empresas que o usuário acessa. O Aprender abre para
    // todo usuário logado (quem vê cada curso é decidido por curso, no servidor).
    if (area === "hub" || area === "learning") return null
    return area === "admin" ? longestMatch(ADMIN_TABLE, pathname) : longestMatch(COMPANY_TABLE, stripCompanySlug(pathname))
}
