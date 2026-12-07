import { isIP } from "node:net"
import type { WebContentsQuery, WebPageContent, WebSearchOutcome } from "../types"
import { BlockedAddressError, pinnedGet, pinnedLookup, systemResolver, type AddressGuard, type HostResolver, type PinnedGet, type PinnedResponse } from "./transport"

/**
 * Leitura direta de páginas pelo servidor (ZC-85): a reserva da leitura do motor Nativo quando o provedor não tem leitor
 * próprio ou ele falha. GET com tempo-limite, só `http`/`https`, proteção contra SSRF — o nome é resolvido DENTRO da
 * conexão (`pinnedLookup`) e endereço privado, loopback, link-local, multicast ou de metadados é recusado antes de
 * conectar, então a conexão só vai ao endereço validado (sem segunda resolução); o mesmo a cada redirecionamento, feito
 * à mão, até 3 —, teto de tamanho, só HTML ou texto, e o HTML vira texto sem biblioteca. Nunca lança: falha vira
 * `{ ok: false }`.
 */

const TIMEOUT_MS = 15_000
const MAX_REDIRECTS = 3
export const DIRECT_READER_MAX_BYTES = 1_500_000
const DEFAULT_MAX_CHARS = 6_000
const USER_AGENT = "Mozilla/5.0 (compatible; ZaturnoReader/1.0)"
const ACCEPTED_TYPES = /^(text\/html|text\/plain|application\/xhtml\+xml)\b/i

export type { HostResolver }

function ipv4Blocked(ip: string): boolean {
    const [a = 0, b = 0, c = 0] = ip.split(".").map(Number)
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true
    if (a === 198 && (b === 18 || b === 19)) return true
    if (a === 198 && b === 51 && c === 100) return true
    if (a === 203 && b === 0 && c === 113) return true
    return a >= 224
}

/** Endereço que o leitor nunca abre (rede interna, loopback, link-local, metadados, multicast, reservado). */
export function isBlockedAddress(address: string): boolean {
    const ip = address.replace(/^\[|\]$/g, "").toLowerCase()
    const version = isIP(ip)
    if (version === 4) return ipv4Blocked(ip)
    if (version !== 6) return true
    const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return ipv4Blocked(mapped[1]!)
    if (ip === "::" || ip === "::1") return true
    if (/^::ffff:/.test(ip)) return true
    const head = parseInt(ip.split(":")[0] || "0", 16)
    if ((head & 0xfe00) === 0xfc00) return true // fc00::/7 (rede local única)
    if ((head & 0xffc0) === 0xfe80) return true // fe80::/10 (link-local)
    if ((head & 0xff00) === 0xff00) return true // multicast
    return false
}

/**
 * Checagem do endereço antes de conectar: esquema, credenciais, nomes internos e IP literal (que não passa pelo
 * `lookup`). Nomes de host são validados dentro da conexão (`pinnedLookup`).
 */
function assertAllowedUrl(url: URL, isBlocked: AddressGuard): void {
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Endereço fora de http/https")
    if (url.username || url.password) throw new Error("Endereço com credenciais")
    const host = url.hostname.replace(/^\[|\]$/g, "")
    if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) throw new Error("Endereço interno")
    if (isIP(host) && isBlocked(host)) throw new Error("Endereço interno")
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", copy: "©", reg: "®", ccedil: "ç", atilde: "ã", otilde: "õ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", acirc: "â", ecirc: "ê", ocirc: "ô", agrave: "à" }

function decodeEntities(text: string): string {
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
        if (code[0] === "#") {
            const value = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
            return Number.isFinite(value) && value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : " "
        }
        return ENTITIES[code.toLowerCase()] ?? whole
    })
}

/** HTML → `{ titulo, texto }`: sem script, estilo, svg e comentários; blocos viram quebra de linha. */
export function htmlToText(html: string): { titulo: string; texto: string } {
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ""
    const body = html
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, " ")
        .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/header|\/footer)\b[^>]*>/gi, "\n")
        .replace(/<[^>]+>/g, " ")
    const texto = decodeEntities(body)
        .split("\n")
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join("\n")
    return { titulo: decodeEntities(title).replace(/\s+/g, " ").trim(), texto }
}

async function readCapped(response: PinnedResponse): Promise<string> {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of response.body) {
        size += chunk.byteLength
        if (size > DIRECT_READER_MAX_BYTES) {
            response.destroy()
            throw new Error("Página grande demais")
        }
        chunks.push(chunk)
    }
    return new TextDecoder().decode(Buffer.concat(chunks))
}

const header = (response: PinnedResponse, name: string) => {
    const value = response.headers[name]
    return Array.isArray(value) ? (value[0] ?? null) : (value ?? null)
}

export interface DirectReaderDeps {
    /** Resolução do nome (a do sistema por padrão); roda UMA vez por conexão, dentro dela. */
    resolve?: HostResolver
    /** Endereço recusado (rede interna, por padrão `isBlockedAddress`). */
    isBlocked?: AddressGuard
    get?: PinnedGet
}

async function readPage(raw: string, maxCaracteres: number, signal: AbortSignal | undefined, deps: Required<DirectReaderDeps>): Promise<WebPageContent> {
    let url: URL
    try {
        url = new URL(raw)
    } catch {
        return { url: raw, titulo: "", texto: "", erro: "Endereço inválido" }
    }
    const timeout = AbortSignal.timeout(TIMEOUT_MS)
    const abort = signal ? AbortSignal.any([timeout, signal]) : timeout
    // O destino da conexão é o endereço validado: a resolução acontece dentro da conexão, sem segunda consulta.
    const lookup = pinnedLookup(deps.resolve, deps.isBlocked)
    try {
        for (let hop = 0; ; hop++) {
            assertAllowedUrl(url, deps.isBlocked)
            const response = await deps.get(url, { signal: abort, lookup, headers: { "user-agent": USER_AGENT, accept: "text/html,text/plain;q=0.9" } })
            if (response.status >= 300 && response.status < 400) {
                response.destroy()
                const location = header(response, "location")
                if (!location || hop >= MAX_REDIRECTS) return { url: raw, titulo: "", texto: "", erro: "Redirecionamentos demais" }
                url = new URL(location, url)
                continue
            }
            const type = header(response, "content-type") ?? "text/html"
            if (response.status < 200 || response.status >= 300) {
                response.destroy()
                return { url: raw, titulo: "", texto: "", erro: `A página respondeu HTTP ${response.status}` }
            }
            if (!ACCEPTED_TYPES.test(type)) {
                response.destroy()
                return { url: raw, titulo: "", texto: "", erro: "A página não é HTML nem texto" }
            }
            const body = await readCapped(response)
            const page = /html/i.test(type) ? htmlToText(body) : { titulo: "", texto: body.trim() }
            return { url: raw, titulo: page.titulo, texto: page.texto.slice(0, maxCaracteres) }
        }
    } catch (error) {
        const reason =
            error instanceof BlockedAddressError
                ? error.message
                : error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
                  ? "A página não respondeu a tempo"
                  : error instanceof Error && /^(Endereço|Página)/.test(error.message)
                    ? error.message
                    : "Não foi possível abrir a página"
        return { url: raw, titulo: "", texto: "", erro: reason }
    }
}

/** Lê as páginas em paralelo. Falha só quando nenhuma abriu; as que não abriram vêm com `erro`. */
export async function readPagesDirect(query: WebContentsQuery, deps: DirectReaderDeps = {}): Promise<WebSearchOutcome<WebPageContent[]>> {
    const startedAt = Date.now()
    const full: Required<DirectReaderDeps> = { resolve: deps.resolve ?? systemResolver, isBlocked: deps.isBlocked ?? isBlockedAddress, get: deps.get ?? pinnedGet }
    const pages = await Promise.all(query.urls.map((url) => readPage(url, query.maxCaracteres ?? DEFAULT_MAX_CHARS, query.signal, full)))
    if (pages.length && pages.every((page) => page.erro)) return { ok: false, error: "Nenhuma página abriu na leitura direta", durationMs: Date.now() - startedAt, tipo: "erro" }
    return { ok: true, data: pages, custoUsd: 0, durationMs: Date.now() - startedAt, motor: "Leitura direta" }
}
