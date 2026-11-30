import type { PasswordResetAccounts, PasswordResetOptions } from "@nandobfer/integracoes/auth/server"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { hashPassword } from "@/lib/auth/password"
import { vercelProductionUrl } from "@/lib/integrations/platform"
import { logger } from "@/lib/logger"
import { PASSWORD_MIN_LENGTH } from "../schemas"

/**
 * Injeções do CRM no "Esqueci minha senha" do módulo `@nandobfer/integracoes/auth` (ZC-78). A conta é o próprio perfil
 * (`users`, id = `authId`): o hash bcrypt fica no `senhaHash` e encerrar as sessões abertas é subir a `sessionVersion`
 * (o callback `jwt` derruba os tokens antigos). O link aponta para `NEXT_PUBLIC_APP_URL`, nunca para o `Host` da
 * requisição. Toda a configuração (validade, limites, e-mail, textos) fica na integração Autenticação.
 */

export const RESET_PASSWORD_PATH = "/reset-password"

export const passwordResetAccounts: PasswordResetAccounts = {
    async findByEmail(email) {
        await dbConnect()
        const user = await User.findOne({ email: email.trim().toLowerCase() }).select({ authId: 1, email: 1, nome: 1, ativo: 1 }).lean()
        return user ? { id: user.authId, email: user.email, name: user.nome, active: user.ativo !== false } : null
    },
    async setPassword(id, password, { endSessions }) {
        await dbConnect()
        const user = await User.findOne({ authId: id, ativo: { $ne: false } }).select("+senhaHash").lean()
        if (!user) return null
        const senhaHash = await hashPassword(password)
        const result = await User.updateOne({ _id: user._id, ativo: { $ne: false } }, { $set: { senhaHash }, ...(endSessions ? { $inc: { sessionVersion: 1 } } : {}) })
        return result.matchedCount > 0 ? { hadPassword: Boolean(user.senhaHash) } : null
    },
}

/** Só em desenvolvimento, sem `NEXT_PUBLIC_APP_URL`, o link aponta para o servidor local. */
const LOCAL_ORIGIN = "http://localhost:3000"

/**
 * Origem pública do link do e-mail: `NEXT_PUBLIC_APP_URL` → domínio de produção da Vercel → servidor local só fora de
 * produção. `null` em produção sem URL configurada: o link sairia para um endereço que ninguém abre.
 */
export function passwordResetPublicOrigin(): string | null {
    const configured = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim() || vercelProductionUrl()
    if (configured) return configured.replace(/\/+$/, "")
    return process.env.NODE_ENV === "production" ? null : LOCAL_ORIGIN
}

/**
 * Opções do módulo, ou `null` sem origem pública (produção sem `NEXT_PUBLIC_APP_URL`): aí a recuperação fica
 * indisponível (sem rotas, sem link na entrada, aviso nas telas) e o log avisa o motivo, em vez de enviar link para
 * `localhost`. A variável é lida ao montar a central (fixa por processo).
 */
export function passwordResetModuleOptions(): PasswordResetOptions | null {
    const origin = passwordResetPublicOrigin()
    if (!origin) {
        logger.warn({ module: "auth", feature: "password-reset" }, '[auth] "Esqueci minha senha" indisponível: defina NEXT_PUBLIC_APP_URL com o endereço público do CRM')
        return null
    }
    return {
        accounts: passwordResetAccounts,
        resetUrl: (token) => `${origin}${RESET_PASSWORD_PATH}?token=${encodeURIComponent(token)}`,
        appName: "Zaturno CRM",
        passwordMinLength: PASSWORD_MIN_LENGTH,
        auditEntity: "Usuario",
    }
}
