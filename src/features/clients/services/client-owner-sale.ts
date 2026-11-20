import { Types } from "mongoose"
import type { CompanyContext } from "@/lib/auth/context"
import { Client } from "@/lib/db/models/Client"
import { loggerFor } from "@/lib/logger"
import { setClientSeller } from "@/features/conversations/services/portfolio-effects"
import { coverageProvisorioFor } from "@/features/portfolios/services/effective-seller"
import { touchClientContact } from "./client-contact"

type Id = Types.ObjectId | string | null | undefined

/**
 * "Fechou a venda" (issues #86 e #245): proposta aprovada ou lead convertido → o responsável pela venda
 * vira o dono do cliente, **mesmo que o cliente seja de outra vendedora** (histórico "Fechou a venda" com
 * o dono anterior e o novo; sem aviso a quem perdeu). Sem cliente, sem responsável ou venda pela própria
 * dona: o dono não muda — a venda pela dona só encerra o Prazo para vender cliente do Bolsão. Na
 * cobertura temporária, a venda do provisório não tira o cliente do titular. Desfazer a aprovação não
 * devolve. Nunca derruba a venda: falha fica no log. A venda também conta como contato da carteira
 * (zera a Devolução ao Bolsão, issue #88). Devolve se o dono mudou.
 */
export async function claimClientOnSale(ctx: CompanyContext, input: { clientId: Id; responsavelId: Id }): Promise<boolean> {
    await touchClientContact(ctx.companyId, input.clientId)
    if (!input.clientId || !input.responsavelId) return false
    const responsavelId = String(input.responsavelId)
    try {
        const client = await Client.findOne({ _id: input.clientId, companyId: ctx.companyId }).select("_id vendedorId").lean()
        if (!client) return false
        const owner = client.vendedorId ? String(client.vendedorId) : null
        if (owner === responsavelId) {
            // Vendeu no prazo: o cliente fica na carteira e passa a seguir a Devolução ao Bolsão normal.
            await Client.updateOne({ _id: client._id, companyId: ctx.companyId, vendedorId: client.vendedorId, carteiraTeste: { $ne: null } }, { $set: { carteiraTeste: null } })
            return false
        }
        if (owner && (await coverageProvisorioFor(ctx.companyId, owner)) === responsavelId) return false
        return await setClientSeller(ctx.companyId, client._id, responsavelId, { userId: ctx.auth.userId, authId: ctx.auth.authId }, "venda")
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).error({ err: error, clientId: String(input.clientId) }, "[clients] Falha ao tornar o vendedor dono na venda")
        return false
    }
}
