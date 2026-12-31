import type { NextRequest } from "next/server"
import { DomainError } from "@/lib/auth/company-route"
import { currentTokenPrincipal } from "@/lib/auth/token-principal-store"
import { appBaseUrl } from "./app-base-url"
import { resolvePublicOrigin } from "./public-origin"

/**
 * Mutação sensível feita com o cookie da sessão: só a própria tela do CRM (origem exata) e com JSON. Outra origem do mesmo
 * site também leva o cookie. O MCP e o Assistente não usam cookie e têm a própria confirmação.
 */
export function assertTrustedMutation(req: NextRequest): void {
    if (currentTokenPrincipal()) return
    const requested = resolvePublicOrigin(req.headers, req.url)
    const origin = req.headers.get("origin")
    if (!origin || (origin !== requested && origin !== new URL(appBaseUrl(requested)).origin)) throw new DomainError(403, "Ação recusada: abra o CRM e tente de novo.", "UNTRUSTED_ORIGIN")
    if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") throw new DomainError(415, "Formato da requisição não aceito.", "JSON_REQUIRED")
}
