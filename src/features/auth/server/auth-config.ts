import { randomUUID } from "crypto"
import { CredentialsSignin, type NextAuthConfig } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import Google from "next-auth/providers/google"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { DomainError } from "@/lib/auth/company-route"
import { logger } from "@/lib/logger"
import { INACTIVE_USER_CODE, SIGN_IN_ERROR_CODES } from "../sign-in-errors"
import { authorizeCredentials } from "../services/credentials"
import { errorMetadata, findOrCreateGoogleAccount } from "../services/account-signup"
import { SIGNUP_UNAVAILABLE_CODE } from "../services/signup-settings"
import type { AuthIntegrationSettings } from "../services/auth-integration"

/**
 * Configuração do Auth.js v5 (adaptação do `auth-options.ts` do dndicas, que é v4). Montada a cada
 * requisição pelo `src/auth.ts` com a integração "Autenticação": métodos de entrada liga/desliga, o Google só entra
 * ligado e com Client ID + Client secret (sempre pedindo a conta), e a duração da sessão vem da integração. Sair
 * encerra todas as sessões da conta (`sessionVersion`, ZC-71). Sessão JWT, sem adapter: a conta é o próprio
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
                // Método desligado na integração (ZC-71): a tela esconde o formulário e o servidor recusa.
                if (!settings.emailPassword) return null
                const outcome = await authorizeCredentials(credentials)
                if (outcome.status === "inactive") throw new InactiveUserSignin()
                return outcome.status === "ok" ? outcome.user : null
            },
        }),
    ]
    // `select_account`: o Google sempre pergunta a conta (não entra calado na conta já aberta no navegador).
    if (settings.google) providers.push(Google({ clientId: settings.google.clientId, clientSecret: settings.google.clientSecret, authorization: { params: { prompt: "select_account" } } }))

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
                    const outcome = await findOrCreateGoogleAccount({ sub: account.providerAccountId, email: profile?.email ?? user.email, name: profile?.name ?? user.name })
                    if (outcome.status === "inactive") return signInRedirect(SIGN_IN_ERROR_CODES.userInactive)
                    if (outcome.status === "linked-elsewhere") return signInRedirect(SIGN_IN_ERROR_CODES.googleLinkedElsewhere)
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
                if (user?.id && Types.ObjectId.isValid(user.id)) {
                    token.id = user.id
                    // Versão das sessões no login (ZC-71): sair em qualquer lugar encerra esta sessão também.
                    await dbConnect()
                    const profile = await User.findOne({ authId: user.id }).select("sessionVersion").lean()
                    token.sv = profile?.sessionVersion ?? 0
                    // Identidade deste login: dois navegadores da mesma conta têm a mesma versão, mas não o mesmo `sid`.
                    token.sid = randomUUID()
                    return token
                }
                // Cada leitura da sessão confere a versão (como no Ciliar): "Sair" em outro lugar a encerrou. Sessões de
                // antes da ZC-71 (sem `sv`) contam como 0 e seguem valendo até o primeiro "Sair".
                if (typeof token.id === "string") {
                    await dbConnect()
                    const profile = await User.findOne({ authId: token.id }).select("sessionVersion").lean()
                    if (profile && (profile.sessionVersion ?? 0) !== (typeof token.sv === "number" ? token.sv : 0)) return null
                }
                return token
            },
            async session({ session, token }) {
                if (session.user && typeof token.id === "string") {
                    session.user.id = token.id
                    session.user.sessionVersion = typeof token.sv === "number" ? token.sv : 0
                    if (typeof token.sid === "string") session.user.loginId = token.sid
                }
                return session
            },
        },
        events: {
            // "Sair" encerra TODAS as sessões abertas da conta (como no Ciliar): a versão sobe e os JWTs antigos deixam de valer.
            async signOut(message) {
                const token = "token" in message ? message.token : null
                if (typeof token?.id !== "string") return
                try {
                    await dbConnect()
                    // Conta de antes da ZC-71 não tem o campo e é lida como versão 0: 0 (ou token sem `sv`) casa também o ausente.
                    const sv = typeof token.sv === "number" ? token.sv : 0
                    await User.updateOne({ authId: token.id, sessionVersion: sv === 0 ? { $in: [0, null] } : sv }, { $inc: { sessionVersion: 1 } })
                    logger.info({ action: "auth.logout", authId: token.id }, "Sessões da conta encerradas")
                } catch (error) {
                    logger.error({ err: error, action: "auth.logout" }, "Falha ao encerrar as sessões da conta")
                }
            },
        },
    }
}
