import type { AuthEmailsOptions, InviteAccounts, InviteOptions, SignupEmailOptions } from "@nandobfer/integracoes/auth/server"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { derivePlatformTheme } from "@/lib/platform-theme/derive"
import { logger } from "@/lib/logger"
import { getPlatformThemeState } from "@/features/platform-theme/services/platform-theme-service"
import { emailLogoUrl } from "@/features/platform-theme/services/email-logo"
import { PASSWORD_MIN_LENGTH } from "../schemas"
import { passwordResetAccounts, passwordResetPublicOrigin } from "./password-reset-module"

/**
 * Injeções do CRM no "Convite por e-mail" e na "Confirmação de cadastro" do módulo `@nandobfer/integracoes/auth`
 * (lib v0.22.0, ZC-82). A conta é o próprio perfil (`users`, id = `authId`), como no "Esqueci minha senha": definir a
 * senha pelo convite grava o `senhaHash` (bcrypt). Os links apontam para `NEXT_PUBLIC_APP_URL`, nunca para o `Host`
 * da requisição; sem endereço público (produção sem a variável), os dois e-mails ficam indisponíveis. Toda a
 * configuração (liga/desliga, validade, textos) fica na integração Autenticação.
 */

export const APP_NAME = "Zaturno CRM"
export const ACCEPT_INVITE_PATH = "/accept-invite"
export const SIGN_IN_PATH = "/sign-in"

export const inviteAccounts: InviteAccounts = {
    async findById(id) {
        await dbConnect()
        const user = await User.findOne({ authId: id }).select({ authId: 1, email: 1, nome: 1, ativo: 1 }).lean()
        return user ? { id: user.authId, email: user.email, name: user.nome, active: user.ativo !== false } : null
    },
    setPassword: passwordResetAccounts.setPassword,
}

function origin(feature: "invite" | "signup-email"): string | null {
    const value = passwordResetPublicOrigin()
    if (!value) logger.warn({ module: "auth", feature }, "[auth] E-mail da Autenticação indisponível: defina NEXT_PUBLIC_APP_URL com o endereço público do CRM")
    return value
}

/** Opções do convite, ou `null` sem endereço público (convite indisponível). */
export function inviteModuleOptions(): InviteOptions | null {
    const base = origin("invite")
    if (!base) return null
    return {
        accounts: inviteAccounts,
        inviteUrl: (token) => `${base}${ACCEPT_INVITE_PATH}?token=${encodeURIComponent(token)}`,
        passwordMinLength: PASSWORD_MIN_LENGTH,
        auditEntity: "Usuario",
    }
}

/** Opções da confirmação de cadastro, ou `null` sem endereço público. */
export function signupEmailModuleOptions(): SignupEmailOptions | null {
    const base = origin("signup-email")
    return base ? { signInUrl: `${base}${SIGN_IN_PATH}`, auditEntity: "Usuario" } : null
}

/** Marca dos e-mails: o nome do app, a cor primária e o logo para fundo claro do Tema (lidos a cada envio). */
export function authEmailsOptions(): AuthEmailsOptions {
    return {
        appName: APP_NAME,
        async brand() {
            const state = await getPlatformThemeState()
            const base = passwordResetPublicOrigin()
            return { appName: APP_NAME, primaryColor: derivePlatformTheme(state.primaria).primary, logoUrl: base ? emailLogoUrl(base, state.versions) : null }
        },
    }
}
