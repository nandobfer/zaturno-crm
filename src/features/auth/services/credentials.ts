import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { rejectWithEqualTiming, verifyPassword } from "@/lib/auth/password"
import { signInSchema } from "../schemas"

/**
 * Login por e-mail e senha (`authorize` do provider Credentials). A senha é conferida ANTES de olhar se
 * o usuário está ativo: assim a mensagem de "sem acesso" só aparece para quem acertou a senha e a tela
 * nunca revela se um e-mail existe — nem pelo tempo: e-mail desconhecido ou perfil sem senha (criado pelo
 * Google) também passam por um `compare` do bcrypt (`rejectWithEqualTiming`) antes de serem recusados.
 */

export type CredentialsOutcome =
    | { status: "ok"; user: { id: string; email: string; name: string } }
    | { status: "invalid" }
    | { status: "inactive" }

export async function authorizeCredentials(raw: unknown): Promise<CredentialsOutcome> {
    const parsed = signInSchema.safeParse(raw)
    if (!parsed.success) return { status: "invalid" }
    const { email, senha } = parsed.data

    await dbConnect()
    const profile = await User.findOne({ email }).select("+senhaHash").lean()
    if (!profile?.senhaHash) {
        await rejectWithEqualTiming(senha)
        return { status: "invalid" }
    }
    if (!(await verifyPassword(senha, profile.senhaHash))) return { status: "invalid" }
    if (profile.ativo === false) return { status: "inactive" }

    await User.updateOne({ _id: profile._id }, { $set: { ultimoAcesso: new Date() } })
    return { status: "ok", user: { id: profile.authId, email: profile.email, name: profile.nome } }
}
