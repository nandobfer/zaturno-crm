import { createHash, randomBytes } from "crypto"
import { DomainError } from "@/lib/auth/company-route"
import { getIntegrationConfig } from "@/lib/integrations/config"
import { GOOGLE_ADS_CALLBACK_PATH, GOOGLE_ADS_SCOPES, GOOGLE_PROCESSING } from "./constants"

/** OAuth do Google Ads (ZC-98): aplicativo próprio, separado do login do CRM. */

const TOKEN_URL = "https://oauth2.googleapis.com/token"

/** O Google respondeu que a autorização não vale mais. */
export class GrantRevokedError extends Error {}

export async function googleApp(): Promise<{ clientId: string; clientSecret: string } | null> {
    const { googleAdsClientId, googleAdsClientSecret } = await getIntegrationConfig("marketing")
    return googleAdsClientId && googleAdsClientSecret ? { clientId: googleAdsClientId, clientSecret: googleAdsClientSecret } : null
}

/** Só da origem pública configurada, nunca do `Host` da requisição. */
export function callbackUrl(): string | null {
    const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "")
    return base ? `${base}${GOOGLE_ADS_CALLBACK_PATH}` : null
}

export async function requireApp(): Promise<{ clientId: string; clientSecret: string; redirectUri: string }> {
    const app = await googleApp()
    const redirectUri = callbackUrl()
    if (!app || !redirectUri) throw new DomainError(409, "O Google Ads ainda não foi configurado pela administração do CRM", "GOOGLE_ADS_NOT_CONFIGURED")
    return { ...app, redirectUri }
}

export const opaque = () => randomBytes(32).toString("base64url")
export const digest = (value: string) => createHash("sha256").update(value).digest("hex")

export function authorizationUrl({ clientId, redirectUri, state, verifier }: { clientId: string; redirectUri: string; state: string; verifier: string }): string {
    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        // `openid` só identifica a conta Google, para a desconexão não derrubar outra conexão da mesma conta.
        scope: ["openid", ...GOOGLE_ADS_SCOPES].join(" "),
        access_type: "offline",
        prompt: "consent",
        state,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
    })
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
}

export interface TokenSet {
    accessToken: string
    venceEm: Date
    refreshToken: string | null
    titular: string | null
    escopos: string[]
}

async function requestToken(params: Record<string, string>): Promise<TokenSet> {
    const response = await fetch(TOKEN_URL, { method: "POST", body: new URLSearchParams(params), signal: AbortSignal.timeout(GOOGLE_PROCESSING.timeoutMs), cache: "no-store" })
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok || typeof body.access_token !== "string") {
        if (body.error === "invalid_grant") throw new GrantRevokedError("Autorização do Google encerrada")
        throw new Error(`Google não emitiu o acesso (${response.status})`)
    }
    return {
        accessToken: body.access_token,
        // Folga para o acesso não vencer no meio de uma chamada.
        venceEm: new Date(Date.now() + (Number(body.expires_in) || 0) * 1000 - 2 * 60_000),
        refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null,
        titular: subjectOf(body.id_token),
        escopos: String(body.scope ?? "").split(" "),
    }
}

/** O token vem direto do Google por TLS: basta ler. */
function subjectOf(idToken: unknown): string | null {
    if (typeof idToken !== "string") return null
    try {
        const { sub } = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { sub?: unknown }
        return typeof sub === "string" ? digest(`google:${sub}`) : null
    } catch {
        return null
    }
}

export async function exchangeCode(code: string, verifier: string): Promise<TokenSet> {
    const { clientId, clientSecret, redirectUri } = await requireApp()
    return requestToken({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri })
}

export async function refreshAccess(refreshToken: string): Promise<TokenSet> {
    const { clientId, clientSecret } = await requireApp()
    return requestToken({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret })
}

/** Encerra a concessão inteira da conta Google para o aplicativo. */
export async function revokeGrant(refreshToken: string): Promise<boolean> {
    const response = await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: refreshToken }), signal: AbortSignal.timeout(GOOGLE_PROCESSING.timeoutMs) }).catch(() => null)
    // 400 = já não valia.
    return Boolean(response && (response.ok || response.status === 400))
}
