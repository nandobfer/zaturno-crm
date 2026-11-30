import type { PasswordResetAccounts, PasswordResetOptions } from "@nandobfer/integracoes/auth/server"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { hashPassword } from "@/lib/auth/password"
import { appBaseUrl } from "@/lib/http/app-base-url"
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

/** Sem `NEXT_PUBLIC_APP_URL` (desenvolvimento), o link aponta para o servidor local, nunca para o `Host` recebido. */
const LOCAL_ORIGIN = "http://localhost:3000"

export const PASSWORD_RESET_MODULE_OPTIONS: PasswordResetOptions = {
    accounts: passwordResetAccounts,
    resetUrl: (token) => `${appBaseUrl(LOCAL_ORIGIN)}${RESET_PASSWORD_PATH}?token=${encodeURIComponent(token)}`,
    appName: "Zaturno CRM",
    passwordMinLength: PASSWORD_MIN_LENGTH,
    auditEntity: "Usuario",
}
