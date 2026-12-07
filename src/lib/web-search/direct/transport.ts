import http from "node:http"
import https from "node:https"
import { lookup as dnsLookup } from "node:dns/promises"
import { isIP, type LookupFunction } from "node:net"

/**
 * Transporte da leitura direta (ZC-85) com o destino FIXADO no que foi validado: a resolução do nome acontece uma única
 * vez, dentro da própria conexão (`lookup` do `http.request`), e o endereço recusado nunca é conectado — não existe uma
 * segunda resolução entre a checagem e a conexão (DNS rebinding). Vale a cada redirecionamento, que é uma nova conexão.
 */

export type HostResolver = (hostname: string) => Promise<string[]>
export type AddressGuard = (address: string) => boolean

export const systemResolver: HostResolver = async (hostname) => (await dnsLookup(hostname, { all: true, verbatim: true })).map((item) => item.address)

export class BlockedAddressError extends Error {
    readonly code = "EBLOCKED"
    constructor() {
        super("Endereço interno")
        this.name = "BlockedAddressError"
    }
}

/** `lookup` da conexão: resolve, recusa se QUALQUER endereço for bloqueado e entrega à conexão só os validados. */
export function pinnedLookup(resolve: HostResolver, isBlocked: AddressGuard): LookupFunction {
    return ((hostname: string, options: { family?: number | string; all?: boolean }, callback: (error: Error | null, address?: unknown, family?: number) => void) => {
        resolve(hostname).then(
            (addresses) => {
                if (!addresses.length || addresses.some(isBlocked)) return callback(new BlockedAddressError())
                const family = options.family === 4 || options.family === "IPv4" ? 4 : options.family === 6 || options.family === "IPv6" ? 6 : 0
                const usable = addresses.filter((address) => !family || isIP(address) === family)
                if (!usable.length) return callback(Object.assign(new Error("Sem endereço da família pedida"), { code: "ENOTFOUND" }))
                if (options.all) return callback(null, usable.map((address) => ({ address, family: isIP(address) })))
                callback(null, usable[0], isIP(usable[0]!))
            },
            (error: unknown) => callback(error instanceof Error ? error : new Error("Falha ao resolver o endereço")),
        )
    }) as unknown as LookupFunction
}

export interface PinnedResponse {
    status: number
    headers: http.IncomingHttpHeaders
    body: AsyncIterable<Buffer>
    destroy(): void
}

export interface PinnedGetOptions {
    signal: AbortSignal
    headers: Record<string, string>
    lookup: LookupFunction
}

export type PinnedGet = (url: URL, options: PinnedGetOptions) => Promise<PinnedResponse>

/** GET sem seguir redirecionamento (quem chama valida o próximo destino), com o `lookup` fixado. */
export const pinnedGet: PinnedGet = (url, options) =>
    new Promise((resolve, reject) => {
        const client = url.protocol === "https:" ? https : http
        const request = client.get(url, { headers: options.headers, lookup: options.lookup, signal: options.signal }, (response) => {
            resolve({ status: response.statusCode ?? 0, headers: response.headers, body: response, destroy: () => response.destroy() })
        })
        request.on("error", reject)
    })
