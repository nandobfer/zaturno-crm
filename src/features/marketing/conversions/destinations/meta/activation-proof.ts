import { createHash, randomBytes, timingSafeEqual } from "crypto"
import type { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { getSessionLoginId } from "@/lib/auth/session"
import { currentTokenPrincipal } from "@/lib/auth/token-principal-store"
import { assertCanManageSends } from "../../../services/access"
import { activationNotConfirmed, assertRevision } from "./connection-rules"

/**
 * Prova de que a pessoa confirmou a ativação na tela (ZC-100). Vale uma vez, por poucos minutos, para este login, este
 * vínculo e esta revisão. O vínculo guarda só o resumo; pedir outra confirmação substitui a anterior.
 */

const TTL_MS = 5 * 60_000

interface Pending {
    hash: string
    revisao: number
    expiraEm: Date
}
interface Confirmable {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    revisao: number
    confirmacaoAtivacao?: Pending | null
}
interface Vinculos {
    find: (companyId: string, id: string) => Promise<Confirmable>
    /** Grava sobre a revisão lida; `false` = ela mudou. */
    store: (connection: Confirmable, pending: Pending) => Promise<boolean>
}

async function digest(ctx: CompanyContext, nonce: string): Promise<string> {
    const loginId = await getSessionLoginId()
    if (!loginId) throw new DomainError(403, "Saia e entre de novo no CRM para confirmar a ativação.", "SESSION_RENEWAL_REQUIRED")
    const { authId } = ctx.auth.real ?? ctx.auth
    return createHash("sha256").update(JSON.stringify([nonce, authId, loginId])).digest("hex")
}

export async function issueProof({ find, store }: Vinculos, ctx: CompanyContext, id: string, revisao: number, now: number): Promise<{ confirmacao: string }> {
    await assertCanManageSends(ctx)
    const connection = await find(ctx.companyId, id)
    assertRevision(connection, revisao)
    const confirmacao = randomBytes(32).toString("base64url")
    const saved = await store(connection, { hash: await digest(ctx, confirmacao), revisao, expiraEm: new Date(now + TTL_MS) })
    if (!saved) assertRevision(await find(ctx.companyId, id), revisao)
    return { confirmacao }
}

/**
 * Devolve o resumo que a ativação consome. `null` = MCP ou Assistente, que já passaram pela confirmação obrigatória da
 * ferramenta.
 */
export async function checkProof({ find }: Pick<Vinculos, "find">, ctx: CompanyContext, id: string, revisao: number, confirmacao: string | undefined, now: number): Promise<string | null> {
    if (currentTokenPrincipal()) return null
    const pending = confirmacao ? (await find(ctx.companyId, id)).confirmacaoAtivacao : null
    if (confirmacao && pending && pending.revisao === revisao && pending.expiraEm.getTime() > now) {
        const received = await digest(ctx, confirmacao)
        if (received.length === pending.hash.length && timingSafeEqual(Buffer.from(received), Buffer.from(pending.hash))) return received
    }
    throw activationNotConfirmed()
}
