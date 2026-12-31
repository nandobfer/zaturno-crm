import { createHash, randomBytes, timingSafeEqual } from "crypto"
import { MarketingMetaConversionLeadsConnection } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { getSessionLoginId } from "@/lib/auth/session"
import { currentTokenPrincipal } from "@/lib/auth/token-principal-store"
import { assertFullSendScope } from "../../../google-ads/services/authority"
import { activationNotConfirmed, assertRevision, findConnection } from "./connection-service"

/**
 * Prova de que a pessoa confirmou a ativação na tela (ZC-101). Vale uma vez, por poucos minutos, para este login, este
 * vínculo e esta revisão. O vínculo guarda só o resumo; pedir outra confirmação substitui a anterior.
 */

const TTL_MS = 5 * 60_000

async function digest(ctx: CompanyContext, nonce: string): Promise<string> {
    const loginId = await getSessionLoginId()
    if (!loginId) throw new DomainError(403, "Saia e entre de novo no CRM para confirmar a ativação.", "SESSION_RENEWAL_REQUIRED")
    const { authId } = ctx.auth.real ?? ctx.auth
    return createHash("sha256")
        .update(JSON.stringify([nonce, authId, loginId]))
        .digest("hex")
}

export async function issueActivationProof(ctx: CompanyContext, id: string, revisao: number, now = Date.now()): Promise<{ confirmacao: string }> {
    await assertFullSendScope(ctx)
    const connection = await findConnection(ctx.companyId, id)
    assertRevision(connection, revisao)
    const confirmacao = randomBytes(32).toString("base64url")
    const confirmacaoAtivacao = { hash: await digest(ctx, confirmacao), revisao, expiraEm: new Date(now + TTL_MS) }
    const saved = await MarketingMetaConversionLeadsConnection.updateOne({ _id: connection._id, companyId: connection.companyId, revisao }, { $set: { confirmacaoAtivacao } })
    if (saved.matchedCount === 0) assertRevision(await findConnection(ctx.companyId, id), revisao)
    return { confirmacao }
}

/**
 * Devolve o resumo que `activateConnection` consome junto da ativação. `null` = MCP ou Assistente, que já passaram pela
 * confirmação obrigatória da ferramenta.
 */
export async function assertActivationProof(ctx: CompanyContext, id: string, revisao: number, confirmacao: string | undefined, now = Date.now()): Promise<string | null> {
    if (currentTokenPrincipal()) return null
    const pending = confirmacao ? (await findConnection(ctx.companyId, id)).confirmacaoAtivacao : null
    if (confirmacao && pending && pending.revisao === revisao && pending.expiraEm.getTime() > now) {
        const received = await digest(ctx, confirmacao)
        if (received.length === pending.hash.length && timingSafeEqual(Buffer.from(received), Buffer.from(pending.hash))) return received
    }
    throw activationNotConfirmed()
}
