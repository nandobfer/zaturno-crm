import { NextRequest } from "next/server"

/**
 * Origem pública da requisição (o endereço que o navegador usou).
 *
 * No container, o Next standalone escuta em `HOSTNAME=0.0.0.0:PORT` e monta `req.url` com esse endereço de
 * bind (`https://0.0.0.0:4012/...`), não com o `Host` recebido. Quem monta URL absoluta a partir de
 * `req.url`/`req.nextUrl.origin` (o Auth.js sem `AUTH_URL`, redirects de rota) levaria o navegador para um
 * endereço inalcançável. A origem vem de `X-Forwarded-Host`/`Host` (o Next preenche o primeiro com o
 * segundo) e `X-Forwarded-Proto`; se o host for o próprio bind, usa `NEXT_PUBLIC_APP_URL`.
 */

/** Endereços de bind: nunca são o que o navegador acessou. `localhost`/`127.0.0.1` valem (dev local). */
const BIND_HOSTNAMES = new Set(["0.0.0.0", "[::]", "::"])

const firstValue = (value: string | null) => value?.split(",")[0]?.trim() || null

/** Só `host[:porta]`: caminho, credenciais, espaço ou outro lixo no header não é um host. */
const HOST_PATTERN = /^[a-z0-9.\-]+(:\d{1,5})?$|^\[[0-9a-f:.]+\](:\d{1,5})?$/i

function originFrom(protocol: string, host: string): URL | null {
    if (!HOST_PATTERN.test(host)) return null
    try {
        return new URL(`${protocol}//${host}`)
    } catch {
        return null
    }
}

function configuredOrigin(): string | null {
    const raw = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim()
    if (!raw) return null
    try {
        return new URL(raw).origin
    } catch {
        return null
    }
}

export function resolvePublicOrigin(headers: Headers, requestUrl: string | URL): string {
    const request = new URL(requestUrl)
    const forwardedProto = firstValue(headers.get("x-forwarded-proto"))?.toLowerCase()
    const protocol = forwardedProto === "http" || forwardedProto === "https" ? `${forwardedProto}:` : request.protocol
    for (const host of [firstValue(headers.get("x-forwarded-host")), firstValue(headers.get("host"))]) {
        if (!host) continue
        const url = originFrom(protocol, host)
        if (url && !BIND_HOSTNAMES.has(url.hostname)) return url.origin
    }
    if (!BIND_HOSTNAMES.has(request.hostname)) return request.origin
    return configuredOrigin() ?? request.origin
}

/** A mesma requisição com a URL na origem pública (como o `reqWithEnvURL` do next-auth faz com `AUTH_URL`). */
export function withPublicOrigin(req: NextRequest): NextRequest {
    const origin = resolvePublicOrigin(req.headers, req.url)
    if (origin === req.nextUrl.origin) return req
    const { href, origin: current } = req.nextUrl
    return new NextRequest(href.replace(current, origin), req)
}
