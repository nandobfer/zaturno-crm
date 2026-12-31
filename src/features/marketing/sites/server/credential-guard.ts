import { createHash } from "node:crypto"
import type { NextRequest } from "next/server"
import { DomainError } from "@/lib/auth/company-route"
import { publicBaseOf } from "@/features/billing/server/request-origin"

/**
 * Guardas das rotas da credencial privada (ZC-94): só a própria tela do CRM, em JSON. O cookie de sessão também vai em
 * formulários de outros endereços do mesmo domínio, e trocar a credencial derruba o servidor do cliente.
 */
export function assertCredentialRequest(req: NextRequest): void {
    if (req.headers.get("origin") !== new URL(publicBaseOf(req)).origin) throw new DomainError(403, "Origem não autorizada", "ORIGIN_NOT_ALLOWED")
    if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") throw new DomainError(415, "Envie os dados em JSON", "UNSUPPORTED_MEDIA_TYPE")
}

/** Impressão da sessão do navegador (o cookie pode vir em partes). A sessão em si nunca é gravada. */
export function sessionFingerprint(req: NextRequest): string {
    const parts = req.cookies.getAll().filter(({ name }) => /^(__Secure-)?authjs\.session-token(\.\d+)?$/.test(name))
    const value = parts.sort((a, b) => a.name.localeCompare(b.name)).map((part) => `${part.name}=${part.value}`).join(";")
    if (!value) throw new DomainError(403, "Sessão não identificada. Entre de novo.", "SESSION_REQUIRED")
    return createHash("sha256").update(value).digest("hex")
}
