/** Origem exata (protocolo, domínio e porta). `http` só no computador local, para testar a instalação. */
export function normalizeOrigin(value: string): string | null {
    try {
        const url = new URL(value.trim())
        const local = url.hostname === "localhost" || url.hostname === "127.0.0.1"
        if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null
        if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null
        if (!local && !url.hostname.includes(".")) return null
        return url.origin
    } catch {
        return null
    }
}
