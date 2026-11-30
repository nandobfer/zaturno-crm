import * as auth from "@nandobfer/integracoes/auth/server"
import type { PasswordResetPublicSettings } from "@nandobfer/integracoes/auth"

/**
 * "Esqueci minha senha" (ZC-78) pelo módulo Autenticação da central: disponibilidade e textos das telas públicas, lidos
 * a cada requisição. Nunca lança (falha cai em indisponível, com os textos de fábrica).
 */

/** A central (e o módulo com as injeções do CRM) sobe no primeiro uso. */
const ready = () => import("@/lib/integrations/runtime")

export async function getPasswordResetSettings(): Promise<PasswordResetPublicSettings> {
    await ready()
    return auth.getPasswordResetPublicSettings()
}
