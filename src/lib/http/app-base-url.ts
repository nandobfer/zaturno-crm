import { vercelProductionUrl } from "@/lib/integrations/platform"

/** URL base pública do app: `NEXT_PUBLIC_APP_URL` → domínio de produção da Vercel → origem da requisição. */
export function appBaseUrl(requestOrigin: string): string {
    const configured = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim()
    const base = configured || vercelProductionUrl() || requestOrigin
    return base.replace(/\/+$/, "")
}

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?$)/i

/**
 * Endereço que um gateway externo consegue chamar: `https` e host público (não `localhost` nem IP
 * privado). Webhooks de pagamento recusam qualquer outro.
 */
export function isPublicHttpsUrl(url: string): boolean {
    try {
        const parsed = new URL(url)
        return parsed.protocol === "https:" && !PRIVATE_HOST.test(parsed.hostname) && parsed.hostname.includes(".")
    } catch {
        return false
    }
}
