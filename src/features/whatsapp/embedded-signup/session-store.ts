import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { EMBEDDED_SIGNUP_SESSION_TTL_MS, WhatsAppEmbeddedSignupSession, type IWhatsAppEmbeddedSignupSession } from "@/lib/db/models/WhatsAppEmbeddedSignupSession"
import { EMBEDDED_SIGNUP_ERROR, type EmbeddedSignupFinishEvent } from "./types"

/**
 * Conexões pendentes do Cadastro incorporado (ZC-81): o token já trocado fica cifrado à espera do PIN de duas etapas,
 * presa à empresa e ao usuário, por até 30 min (TTL).
 */

export async function openPinSession(
    ctx: CompanyContext,
    input: { wabaId: string; phoneNumberId: string; evento: EmbeddedSignupFinishEvent; rotulo: string | null; appId: string; accessToken: string },
    now = new Date(),
): Promise<string> {
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    const userId = new Types.ObjectId(ctx.auth.userId)
    // Uma conexão pendente por número e pessoa: a nova substitui a antiga.
    await WhatsAppEmbeddedSignupSession.deleteMany({ companyId, userId, phoneNumberId: input.phoneNumberId })
    const created = await WhatsAppEmbeddedSignupSession.create({
        companyId,
        userId,
        wabaId: input.wabaId,
        phoneNumberId: input.phoneNumberId,
        evento: input.evento,
        rotulo: input.rotulo,
        appId: input.appId,
        accessToken: encryptSecret(input.accessToken),
        tentativas: 0,
        expiraEm: new Date(now.getTime() + EMBEDDED_SIGNUP_SESSION_TTL_MS),
    })
    return String(created._id)
}

const notFound = () => new DomainError(404, "Conexão não encontrada. Conecte o número de novo.", EMBEDDED_SIGNUP_ERROR.sessionNotFound)

/** Sessão da empresa E da pessoa (de outra empresa, de outra pessoa ou inexistente = 404); vencida = 410. */
export async function loadPinSession(ctx: CompanyContext, sessaoId: string, now = new Date()): Promise<IWhatsAppEmbeddedSignupSession> {
    if (!Types.ObjectId.isValid(sessaoId)) throw notFound()
    await dbConnect()
    const session = (await WhatsAppEmbeddedSignupSession.findOne({
        _id: new Types.ObjectId(sessaoId),
        companyId: new Types.ObjectId(ctx.companyId),
        userId: new Types.ObjectId(ctx.auth.userId),
    }).lean()) as IWhatsAppEmbeddedSignupSession | null
    if (!session) throw notFound()
    if (new Date(session.expiraEm).getTime() <= now.getTime()) {
        await WhatsAppEmbeddedSignupSession.deleteOne({ _id: session._id, companyId: session.companyId })
        throw new DomainError(410, "A conexão com a Meta expirou. Conecte de novo.", EMBEDDED_SIGNUP_ERROR.expired)
    }
    return session
}

export async function deletePinSession(ctx: CompanyContext, sessaoId: string): Promise<void> {
    if (!Types.ObjectId.isValid(sessaoId)) return
    await dbConnect()
    await WhatsAppEmbeddedSignupSession.deleteOne({ _id: new Types.ObjectId(sessaoId), companyId: new Types.ObjectId(ctx.companyId), userId: new Types.ObjectId(ctx.auth.userId) })
}

export async function countPinAttempt(session: IWhatsAppEmbeddedSignupSession): Promise<void> {
    await WhatsAppEmbeddedSignupSession.updateOne({ _id: session._id, companyId: session.companyId }, { $inc: { tentativas: 1 } })
}
