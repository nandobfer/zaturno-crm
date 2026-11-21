import { CredentialsSignin, type NextAuthConfig } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import Google from "next-auth/providers/google"
import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import { logger } from "@/lib/logger"
import { INACTIVE_USER_CODE, SIGN_IN_ERROR_CODES } from "../sign-in-errors"
import { authorizeCredentials } from "../services/credentials"
import { errorMetadata, findOrCreateGoogleAccount } from "../services/account-signup"
import { SIGNUP_UNAVAILABLE_CODE } from "../services/signup-settings"
import type { AuthIntegrationSettings } from "../services/auth-integration"

/**
 * Configuração do Auth.js v5 (adaptação do `auth-options.ts` do dndicas, que é v4). Montada a cada
 * requisição pelo `src/auth.ts` com a integração "Autenticação": o Google só entra com Client ID +
 * Client secret, e a duração da sessão vem da integração. Sessão JWT, sem adapter: a conta é o próprio
 * perfil (`users`), e `session.user.id` é o `authId`.
 */

export const SIGN_IN_PAGE = "/sign-in"

/** Usuário desativado que acertou a senha: a tela mostra "Usuário sem acesso…". */
export class InactiveUserSignin extends CredentialsSignin {
    override code = INACTIVE_USER_CODE
}

const signInRedirect = (code: string) => `${SIGN_IN_PAGE}?error=${code}`

export function buildAuthConfig(settings: AuthIntegrationSettings): NextAuthConfig {
    const providers: NextAuthConfig["providers"] = [
        Credentials({
            id: "credentials",
            name: "E-mail e senha",
            credentials: { email: { label: "E-mail", type: "email" }, senha: { label: "Senha", type: "password" } },
            async authorize(credentials) {
                const outcome = await authorizeCredentials(credentials)
                if (outcome.status === "inactive") throw new InactiveUserSignin()
                return outcome.status === "ok" ? outcome.user : null
            },
        }),
    ]
    if (settings.google) providers.push(Google({ clientId: settings.google.clientId, clientSecret: settings.google.clientSecret }))

    return {
        secret: process.env.AUTH_SECRET,
        trustHost: process.env.AUTH_TRUST_HOST === "true" || Boolean(process.env.VERCEL) || process.env.NODE_ENV !== "production",
        session: { strategy: "jwt", maxAge: settings.session.maxAge, updateAge: settings.session.updateAge },
        pages: { signIn: SIGN_IN_PAGE, error: SIGN_IN_PAGE },
        providers,
        callbacks: {
            async signIn({ account, profile, user }) {
                if (account?.provider !== "google") return true
                // Só e-mail confirmado pelo Google liga (ou cria) a conta do CRM com aquele e-mail.
                if ((profile as { email_verified?: unknown } | undefined)?.email_verified !== true) {
                    logger.warn({ provider: "google", code: "EMAIL_UNVERIFIED" }, "Login com Google recusado: e-mail não verificado")
                    return signInRedirect(SIGN_IN_ERROR_CODES.googleFailed)
                }
                try {
                    const outcome = await findOrCreateGoogleAccount({ email: profile?.email ?? user.email, name: profile?.name ?? user.name })
                    if (outcome.status === "inactive") return signInRedirect(SIGN_IN_ERROR_CODES.userInactive)
                    if (outcome.status === "no-email") return signInRedirect(SIGN_IN_ERROR_CODES.googleFailed)
                    user.id = outcome.user.id
                    user.email = outcome.user.email
                    user.name = outcome.user.name
                    return true
                } catch (error) {
                    if (error instanceof DomainError && error.code === SIGNUP_UNAVAILABLE_CODE) {
                        logger.warn({ code: SIGNUP_UNAVAILABLE_CODE, provider: "google" }, "Primeiro login Google bloqueado: perfil padrão indisponível")
                        return signInRedirect(SIGN_IN_ERROR_CODES.signupUnavailable)
                    }
                    // Só metadados: o E11000 carrega o valor duplicado (o e-mail).
                    logger.error({ provider: "google", ...errorMetadata(error) }, "Falha no login com Google")
                    return signInRedirect(SIGN_IN_ERROR_CODES.googleFailed)
                }
            },
            async jwt({ token, user }) {
                if (user?.id && Types.ObjectId.isValid(user.id)) token.id = user.id
                return token
            },
            async session({ session, token }) {
                if (session.user && typeof token.id === "string") session.user.id = token.id
                return session
            },
        },
    }
}
