/**
 * URL de um servidor compatível com o protocolo do Pusher (ex.: Soketi) — módulo PURO,
 * usado pelo servidor, pelo navegador e pela validação do formulário.
 *
 * `http`/`ws` = sem TLS; `https`/`wss` = com TLS. Sem porta explícita, usa 80/443. Só a
 * origem é aceita: caminho, query ou fragmento tornam a URL inválida.
 */

export interface PusherEndpoint {
    host: string
    port: number
    useTLS: boolean
}

const TLS_PROTOCOLS = new Set(["https:", "wss:"])
const PLAIN_PROTOCOLS = new Set(["http:", "ws:"])

/** `null` quando a URL está vazia ou não é uma origem http(s)/ws(s) válida. */
export function parsePusherUrl(raw: string | undefined | null): PusherEndpoint | null {
    const value = raw?.trim()
    if (!value) return null
    let url: URL
    try {
        url = new URL(value)
    } catch {
        return null
    }
    const useTLS = TLS_PROTOCOLS.has(url.protocol)
    if (!useTLS && !PLAIN_PROTOCOLS.has(url.protocol)) return null
    if (!url.hostname || url.username || url.password) return null
    if ((url.pathname !== "" && url.pathname !== "/") || url.search || url.hash) return null
    const port = url.port ? Number(url.port) : useTLS ? 443 : 80
    return { host: url.hostname, port, useTLS }
}

export function isValidPusherUrl(raw: string | undefined | null): boolean {
    return parsePusherUrl(raw) !== null
}
