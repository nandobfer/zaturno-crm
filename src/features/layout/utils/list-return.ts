/**
 * Volta de uma tela de detalhe para a lista com os filtros que estavam aplicados (#188): toda lista com filtros
 * na URL (`useUrlFilters`) guarda a query string na sessão do navegador, por caminho, e a trilha do cabeçalho
 * (e o nome da página na barra superior) usa esse endereço. Sem nada guardado, volta para a lista sem filtros.
 */

const storageKey = (pathname: string) => `crm:list-search:${pathname}`

export function rememberListSearch(pathname: string, search: string): void {
    try {
        window.sessionStorage.setItem(storageKey(pathname), search && !search.startsWith("?") ? `?${search}` : search)
    } catch {
        // Sessão indisponível: a volta abre a lista sem filtros.
    }
}

export function listReturnHref(listHref: string): string {
    try {
        return `${listHref}${window.sessionStorage.getItem(storageKey(listHref)) ?? ""}`
    } catch {
        return listHref
    }
}
