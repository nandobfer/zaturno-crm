/** Cookie do menu recolhido em trilho (#188): lido no servidor para a página já abrir no estado certo. */
export const SIDEBAR_COLLAPSED_COOKIE = "crm-sidebar-collapsed"

export function isSidebarCollapsed(value: string | undefined): boolean {
    return value === "1"
}
