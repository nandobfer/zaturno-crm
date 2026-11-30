import * as auth from "@nandobfer/integracoes/auth/server"
import { passwordResetTexts, type PasswordResetPublicSettings } from "@nandobfer/integracoes/auth"
import { logger } from "@/lib/logger"
import { PASSWORD_MIN_LENGTH } from "../schemas"

/**
 * "Esqueci minha senha" (ZC-78) pelo módulo Autenticação da central: disponibilidade e textos das telas públicas, lidos
 * a cada requisição. Nunca lança (falha cai em indisponível, com os textos de fábrica).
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
