import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { PortfolioRequest, type IPortfolioRequest } from "@/lib/db/models/PortfolioRequest"
import type { CompanyContext } from "@/lib/auth/context"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { PendingDto } from "../types"
import { contactReference, daysUntilReturn, warningFilter } from "../utils/return-rule"
import { managerBranches, portfoliosClientScope } from "./portfolios-access"
import { toRequestDtos } from "./request-service"
import { getReturnSettings } from "./settings-service"

const WARNING_LIMIT = 100

/**
 * Carteiras › Pendências (issue #88): os pedidos aguardando das filiais de quem gere (com
 * `portfolios.requests.decide`) e os clientes perto de voltar ao Bolsão (os mais próximos primeiro).
 */
export async function listPending(ctx: CompanyContext, now: Date = new Date()): Promise<PendingDto> {
    await dbConnect()
    const branches = await managerBranches(ctx)
    const settings = await getReturnSettings(ctx.companyId)

    let pedidos: PendingDto["pedidos"] = []
    if (ctx.can("portfolios.requests.decide")) {
        const filter: Record<string, unknown> = { companyId: new Types.ObjectId(ctx.companyId), status: "aguardando" }
        if (branches !== "global") filter.filialIds = { $in: branches.map((id) => new Types.ObjectId(id)) }
        const rows = (await PortfolioRequest.find(filter).sort({ createdAt: 1 }).limit(200).lean()) as IPortfolioRequest[]
        pedidos = await toRequestDtos(ctx.companyId, rows)
    }

    const warning = warningFilter(settings, now)
    if (!warning) return { pedidos, pertoDoBolsao: [], pertoDoBolsaoTotal: 0, devolucaoAtiva: false }
    const filter = { $and: [await portfoliosClientScope(ctx), { vendedorId: { $ne: null } }, warning] }
    const [total, rows] = await Promise.all([
        Client.countDocuments(filter),
        Client.find(filter).sort({ carteiraContatoEm: 1, _id: 1 }).limit(WARNING_LIMIT).select("_id razaoSocial nomeFantasia cidade uf filialId vendedorId carteiraContatoEm ultimaCompraEm").lean(),
    ])
    const [branchRows, sellers] = await Promise.all([
        Branch.find({ companyId: ctx.companyId, _id: { $in: rows.flatMap((row) => (row.filialId ? [row.filialId] : [])) } }).select("nome").lean(),
        userDisplayNames(rows.map((row) => (row.vendedorId ? String(row.vendedorId) : null))),
    ])
    const branchNames = new Map(branchRows.map((branch) => [String(branch._id), branch.nome as string]))
    const pertoDoBolsao = rows
        .map((row) => {
            const vendedorId = row.vendedorId ? String(row.vendedorId) : null
            return {
                clientId: String(row._id),
                razaoSocial: row.razaoSocial,
                nomeFantasia: row.nomeFantasia ?? null,
                cidade: row.cidade ?? "",
                uf: row.uf ?? "",
                filialNome: row.filialId ? (branchNames.get(String(row.filialId)) ?? null) : null,
                vendedorId,
                vendedorNome: vendedorId ? (sellers.get(vendedorId) ?? null) : null,
                dias: daysUntilReturn(contactReference(row.carteiraContatoEm, row.ultimaCompraEm), settings, now) ?? 0,
            }
        })
        .sort((a, b) => a.dias - b.dias)
    return { pedidos, pertoDoBolsao, pertoDoBolsaoTotal: total, devolucaoAtiva: true }
}
