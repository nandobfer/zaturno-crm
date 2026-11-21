import { getIntegrationConfig } from "@/lib/integrations/config"
import { AUTH_SESSION_MAX_AGE_DAYS_DEFAULT, AUTH_SESSION_UPDATE_AGE_DAYS_DEFAULT } from "@/lib/integrations/catalog"
import { logger } from "@/lib/logger"

/**
 * Leitura da integração "Autenticação" pelo Auth.js (resolvida a cada requisição, como o
 * `buildAuthOptions()` do dndicas). Falha ao ler a integração nunca derruba o login por senha:
 * cai no padrão (sem Google, sessão padrão).
 */

const DAY_SECONDS = 60 * 60 * 24

export interface GoogleOAuthCredentials {
    clientId: string
    clientSecret: string
}

export interface SessionDurations {
    /** Segundos. */
    maxAge: number
    /** Segundos. */
    updateAge: number
}

export const DEFAULT_SESSION_DURATIONS: SessionDurations = {
    maxAge: AUTH_SESSION_MAX_AGE_DAYS_DEFAULT * DAY_SECONDS,
    updateAge: AUTH_SESSION_UPDATE_AGE_DAYS_DEFAULT * DAY_SECONDS,
}

export interface AuthIntegrationSettings {
    google: GoogleOAuthCredentials | null
    session: SessionDurations
}

const positiveDays = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback)

export async function getAuthIntegrationSettings(): Promise<AuthIntegrationSettings> {
    try {
        const config = await getIntegrationConfig("auth")
        const clientId = config.clientId?.trim()
        const clientSecret = config.clientSecret?.trim()
        const maxAgeDays = positiveDays(config.sessionMaxAgeDays, AUTH_SESSION_MAX_AGE_DAYS_DEFAULT)
        const updateAgeDays = Math.min(positiveDays(config.sessionUpdateAgeDays, AUTH_SESSION_UPDATE_AGE_DAYS_DEFAULT), maxAgeDays)
        return {
            google: clientId && clientSecret ? { clientId, clientSecret } : null,
            session: { maxAge: Math.round(maxAgeDays * DAY_SECONDS), updateAge: Math.round(updateAgeDays * DAY_SECONDS) },
        }
    } catch (error) {
        logger.error({ err: error }, "[auth] Configuração da integração Autenticação indisponível")
        return { google: null, session: DEFAULT_SESSION_DURATIONS }
    }
}

/** O "Entrar com Google" aparece? (integração com Client ID e Client secret). */
export async function isGoogleSignInEnabled(): Promise<boolean> {
    return (await getAuthIntegrationSettings()).google !== null
}
