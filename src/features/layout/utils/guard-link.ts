interface ClickLike {
    button: number
    metaKey: boolean
    ctrlKey: boolean
    shiftKey: boolean
    altKey: boolean
    defaultPrevented: boolean
}

interface AnchorLike {
    href: string
    target: string
    hasAttribute(name: string): boolean
}

interface CurrentLocation {
    origin: string
    pathname: string
    search: string
}

/**
 * Destino interno (caminho + busca + hash) de um clique em link que sai da tela atual, ou `null`
 * quando o clique não deve ser interceptado: botão do meio/modificadores (nova aba), `target`
 * externo, download, outra origem, só âncora (`#`) ou a mesma URL.
 */
export function guardedLinkTarget(event: ClickLike, anchor: AnchorLike | null, current: CurrentLocation): string | null {
    if (!anchor || event.defaultPrevented || event.button !== 0) return null
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
    if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return null
    let url: URL
    try {
        url = new URL(anchor.href, current.origin)
    } catch {
        return null
    }
    if (url.origin !== current.origin) return null
    if (url.pathname === current.pathname && url.search === current.search) return null
    return `${url.pathname}${url.search}${url.hash}`
}
