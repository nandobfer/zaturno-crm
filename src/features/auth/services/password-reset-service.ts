import * as auth from "@nandobfer/integracoes/auth/server"
import { inviteTexts, passwordResetTexts, type InvitePublicSettings, type PasswordResetPublicSettings } from "@nandobfer/integracoes/auth"
import { logger } from "@/lib/logger"
import { PASSWORD_MIN_LENGTH } from "../schemas"

/**
 * "Esqueci minha senha" (ZC-78) e a página do convite por e-mail (ZC-82) pelo módulo Autenticação da central:
 * disponibilidade e textos das telas públicas, lidos a cada requisição. Nunca lança (falha cai em indisponível, com os
 * textos de fábrica).
 */

/** A central (e o módulo com as injeções do CRM) sobe no primeiro uso. */
const ready = () => import("@/lib/integrations/runtime")

export async function getPasswordResetSettings(): Promise<PasswordResetPublicSettings> {
    try {
        await ready()
        return await auth.getPasswordResetPublicSettings()
    } catch (error) {
        logger.error({ err: error }, '[auth] Configuração do "Esqueci minha senha" indisponível')
        return { available: false, reason: "disabled", passwordMinLength: PASSWORD_MIN_LENGTH, texts: passwordResetTexts({}) }
    }
}

/**
 * Página do convite por e-mail (ZC-82): se o link pode ser aceito e os textos da tela. Nunca lança (falha ou app sem o
 * convite ligado cai em não aceitável, com os textos de fábrica).
 */
export async function getInviteSettings(): Promise<InvitePublicSettings> {
    const fallback: InvitePublicSettings = { acceptable: false, passwordMinLength: PASSWORD_MIN_LENGTH, texts: inviteTexts({}) }
    try {
        await ready()
        if (!auth.isInviteConfigured()) return fallback
        return await auth.getInvitePublicSettings()
    } catch (error) {
        logger.error({ err: error }, "[auth] Configuração do convite por e-mail indisponível")
        return fallback
    }
}
