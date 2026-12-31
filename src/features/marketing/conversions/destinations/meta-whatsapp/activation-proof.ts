import { createHmac, timingSafeEqual } from "crypto"
import { User } from "@/lib/db/models/User"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { currentTokenPrincipal } from "@/lib/auth/token-principal-store"
import { assertCanManageSends } from "../../../services/access"
import { assertRevision, findConnection } from "./connection-service"

/**
 * Prova de que a pessoa confirmou a ativação na tela (ZC-100). Vale poucos minutos, para esta sessão, este vínculo e esta
 * revisão; como ativar muda a revisão, ela serve uma vez só.
 */

const TTL_MS = 5 * 60_000

async function sign(ctx: CompanyContext, id: string, revisao: number, expiresAt: number): Promise<string> {
    const secret = process.env.AUTH_SECRET
    if (!secret) throw new Error("AUTH_SECRET ausente")
    const { authId } = ctx.auth.real ?? ctx.auth
    // Sair do CRM muda a versão da sessão e invalida a prova.
    const user = (await User.findOne({ authId }).select("sessionVersion").lean()) as { sessionVersion?: number } | null
    return createHmac("sha256", secret).update(JSON.stringify(["meta-whatsapp:ativar", ctx.companyId, authId, user?.sessionVersion ?? 0, id, revisao, expiresAt])).digest("base64url")
}

export async function issueActivationProof(ctx: CompanyContext, id: string, revisao: number, now = Date.now()): Promise<{ confirmacao: string }> {
    await assertCanManageSends(ctx)
    assertRevision(await findConnection(ctx.companyId, id), revisao)
    const expiresAt = now + TTL_MS
    return { confirmacao: `${expiresAt}.${await sign(ctx, id, revisao, expiresAt)}` }
}

/** As ferramentas do MCP e do Assistente já passaram pela confirmação obrigatória delas. */
export async function assertActivationProof(ctx: CompanyContext, id: string, revisao: number, confirmacao: string | undefined, now = Date.now()): Promise<void> {
    if (currentTokenPrincipal()) return
    const [expires = "", signature = ""] = (confirmacao ?? "").split(".")
    const expiresAt = Number(expires)
    if (Number.isSafeInteger(expiresAt) && expiresAt > now) {
        const expected = Buffer.from(await sign(ctx, id, revisao, expiresAt))
        const received = Buffer.from(signature)
        if (expected.length === received.length && timingSafeEqual(expected, received)) return
    }
    throw new DomainError(403, "Confirme a ativação de novo.", "ACTIVATION_NOT_CONFIRMED")
}
