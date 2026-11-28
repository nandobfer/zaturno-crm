import { headers } from "next/headers"
import { vercelProductionUrl } from "@/lib/integrations/platform"
import { resolvePublicOrigin } from "@/lib/http/public-origin"

function originOf(raw: string | null | undefined): string | null {
    const value = (raw ?? "").trim()
    if (!value) return null
    try {
        return new URL(value.includes("://") ? value : `https://${value}`).origin
    } catch {
        return null
    }
}

/**
 * Origem pública do site, para os endereços absolutos das páginas públicas (canônico, Open Graph, sitemap e robots,
 * ZC-58): `NEXT_PUBLIC_APP_URL` → domínio de produção → a origem da própria requisição (`Host`/`X-Forwarded-*`).
 */
export async function publicSiteOrigin(): Promise<string> {
    const configured = originOf(process.env.NEXT_PUBLIC_APP_URL) ?? originOf(vercelProductionUrl())
    if (configured) return configured
    const list = await headers()
    return resolvePublicOrigin(list, "http://localhost")
}
