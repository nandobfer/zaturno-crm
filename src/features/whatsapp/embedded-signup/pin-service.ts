import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { NumberCredentialsInput } from "../meta/account-validation"
import { decryptOrNull, ensureCloudApiRegistered } from "../numbers/number-service"
import type { EmbeddedSignupPinFormData } from "../numbers/schemas"
import type { WhatsAppNumberDto } from "../numbers/types"
import { assertCanConnect, readConnectedNumber, saveConnectedNumber } from "./connect-service"
import { countPinAttempt, deletePinSession, loadPinSession } from "./session-store"
import { atStep } from "./steps"
import { EMBEDDED_SIGNUP_ERROR } from "./types"

/**
 * Conclusão do Cadastro incorporado com o PIN de duas etapas (ZC-81, D1): o número já tinha verificação em duas etapas
 * definida fora do Zaturno e o PIN gerado foi recusado. Com o PIN informado, repete as pré-checagens (número duplicado e
 * limite do plano), relê o número, registra na API de Nuvem e grava pelo mesmo caminho do cadastro manual (o PIN aceito é
 * guardado e copiado para os outros cadastros do número). PIN errado → 422 no campo, e a sessão continua até vencer.
 */

export async function submitEmbeddedSignupPin(ctx: CompanyContext, sessaoId: string, input: EmbeddedSignupPinFormData): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para cadastrar números de WhatsApp")
    const session = await loadPinSession(ctx, sessaoId)
    const app = await assertCanConnect(ctx, session.phoneNumberId)
    if (app.appId !== session.appId) throw new DomainError(409, "O App do Zaturno mudou durante a conexão. Conecte de novo.", EMBEDDED_SIGNUP_ERROR.expired)
    const accessToken = decryptOrNull(session.accessToken)
    if (!accessToken) throw new DomainError(410, "A conexão com a Meta expirou. Conecte de novo.", EMBEDDED_SIGNUP_ERROR.expired)

    const credentials: NumberCredentialsInput = { wabaId: session.wabaId, phoneNumberId: session.phoneNumberId, accessToken, appId: app.appId, appSecret: app.appSecret }
    const snapshot = await readConnectedNumber(credentials)
    let decision
    try {
        decision = await atStep("registro", () => ensureCloudApiRegistered(credentials, snapshot, input.twoStepPin, null))
    } catch (error) {
        await countPinAttempt(session)
        throw error
    }
    const number = await saveConnectedNumber(ctx, { credentials, snapshot, decision, rotulo: session.rotulo, coexistencia: false })
    await deletePinSession(ctx, sessaoId)
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ numberId: number.id }, "[whatsapp] Número conectado pelo Cadastro incorporado (com PIN)")
    return number
}

/** A pessoa desistiu da conexão pendente: o token guardado é apagado. */
export async function discardEmbeddedSignupSession(ctx: CompanyContext, sessaoId: string): Promise<void> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para cadastrar números de WhatsApp")
    await deletePinSession(ctx, sessaoId)
}
