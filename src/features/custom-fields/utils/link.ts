import { KNOWN_TLDS } from "../constants"
import type { CustomFieldDto, CustomFieldValue } from "../types"

export interface CustomFieldLink {
    /** Endereço aberto em nova guia (`https://` acrescentado quando o valor vem sem esquema). */
    href: string
    /** Rótulo do link: o valor exatamente como foi gravado. */
    texto: string
}

const HTTP_SCHEME = /^https?:\/\//i
const OTHER_SCHEME = /^[a-z][a-z0-9+.-]*:/i
/** `host:porta` sem esquema (`zaturno.com.br:8080/loja`): os dois-pontos são da porta, não de um esquema. */
const HOST_PORT = /^[^/:?#]+:\d+(?:[/?#]|$)/
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/
const TLD = /^[a-z]{2,}$/

/**
 * Host aceito como site: ao menos dois rótulos, nenhum vazio nem com hífen na ponta, e final só de letras
 * (2+). `requireKnownTld` (valor sem esquema e sem `www.`) exige um final de `KNOWN_TLDS`.
 */
export function isLinkHost(hostname: string, requireKnownTld: boolean): boolean {
    const labels = hostname.toLowerCase().split(".")
    if (labels.length < 2 || !labels.every((label) => HOST_LABEL.test(label))) return false
    const tld = labels[labels.length - 1]!
    if (!TLD.test(tld)) return false
    return !requireKnownTld || KNOWN_TLDS.has(tld)
}

/**
 * Link de um campo personalizado Texto cujo valor é um endereço de site (ZC-68), ou `null` (continua texto).
 * Só exibição: o valor gravado não muda. Espaço, vírgula, ponto e vírgula, `@` (e-mail) ou mais de um
 * `://` (mais de um endereço) nunca viram link; esquema diferente de http(s) também não.
 */
export function customFieldLink(def: Pick<CustomFieldDto, "tipo">, value: CustomFieldValue | undefined): CustomFieldLink | null {
    if (def.tipo !== "texto" || typeof value !== "string") return null
    const trimmed = value.trim()
    if (!trimmed || /[\s,;@]/.test(trimmed) || trimmed.split("://").length > 2) return null
    const hasScheme = HTTP_SCHEME.test(trimmed)
    if (!hasScheme && OTHER_SCHEME.test(trimmed) && !HOST_PORT.test(trimmed)) return null
    const href = hasScheme ? trimmed : `https://${trimmed}`
    let url: URL
    try {
        url = new URL(href)
    } catch {
        return null
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    const requireKnownTld = !hasScheme && !/^www\./i.test(trimmed)
    if (!isLinkHost(url.hostname, requireKnownTld)) return null
    return { href, texto: value }
}
