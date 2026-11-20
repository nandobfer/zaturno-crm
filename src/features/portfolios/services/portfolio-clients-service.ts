import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client, type IClient } from "@/lib/db/models/Client"
import type { CompanyContext } from "@/lib/auth/context"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { clientSearchFilter } from "@/features/clients/services/client-search"
import { clientPurchaseStatus, getPurchaseRules, purchaseStatusFilter, usesRiskBand } from "@/features/clients/services/purchase-status-service"
import { PURCHASE_STATUSES } from "@/features/clients/constants"
import { PORTFOLIO_SELECTION_MAX } from "../constants"
import type { PortfoliosClientsQuery } from "../schemas"
import type { PortfoliosClientsResponse } from "../types"
import { warningFilter } from "../utils/return-rule"
import { portfoliosClientScope } from "./portfolios-access"
import { portfolioBadges } from "./portfolio-badges"
import { getReturnSettings } from "./settings-service"

/**
 * Lista de clientes da tela Carteiras (issue #88): os clientes das filiais de quem gere (Diretoria: a
 * empresa toda), com filtros de vendedor ("Sem vendedor" só com "Ver o Bolsão"), filial, cidade,
 * situação de compra e "Perto de voltar ao Bolsão". Ordem por nome. Filtros só restringem o escopo.
 */

type Filter = Record<string, unknown>

async function listFilter(ctx: CompanyContext, query: PortfoliosClientsQuery, now: Date): Promise<{ filter: Filter; base: Filter; faixaEmRisco: boolean; devolucaoAtiva: boolean }> {
    const scoped = await portfoliosClientScope(ctx)
    const podeVerBolsao = ctx.can("conversations.bolsao")
    const base: Filter = podeVerBolsao ? scoped : { ...scoped, vendedorId: { $ne: null } }
    const and: Filter[] = [base]
    const search = await clientSearchFilter(ctx.companyId, query.busca)
    if (search) and.push(search)
    const sellers = (query.vendedor ?? []).filter((value) => value !== "sem").map((id) => new Types.ObjectId(id))
    const semVendedor = podeVerBolsao && Boolean(query.vendedor?.includes("sem"))
    if (sellers.length || semVendedor) and.push({ $or: [...(sellers.length ? [{ vendedorId: { $in: sellers } }] : []), ...(semVendedor ? [{ vendedorId: null }] : [])] })
    if (query.filial?.length) and.push({ filialId: { $in: query.filial.map((id) => new Types.ObjectId(id)) } })
    if (query.cidade?.length) and.push({ cidade: { $in: query.cidade } })
    const rules = await getPurchaseRules(ctx.companyId)
    const faixaEmRisco = usesRiskBand(rules)
    const available = faixaEmRisco ? PURCHASE_STATUSES : PURCHASE_STATUSES.filter((status) => status !== "em_risco")
    const chosen = available.filter((status) => query.compras?.includes(status))
    if (chosen.length && chosen.length < PURCHASE_STATUSES.length) and.push(purchaseStatusFilter(rules, chosen, now))
    const settings = await getReturnSettings(ctx.companyId)
    if (query.alerta?.includes("perto_bolsao")) {
        const warning = warningFilter(settings, now)
        and.push(warning ? { $and: [{ vendedorId: { $ne: null } }, warning] } : { _id: null })
    }
    return { filter: and.length === 1 ? and[0]! : { $and: and }, base, faixaEmRisco, devolucaoAtiva: settings.ativa }
}

export async function listPortfoliosClients(ctx: CompanyContext, query: PortfoliosClientsQuery, now: Date = new Date()): Promise<PortfoliosClientsResponse> {
    await dbConnect()
    const { filter, base, faixaEmRisco, devolucaoAtiva } = await listFilter(ctx, query, now)
    const [total, rows] = await Promise.all([Client.countDocuments(filter), Client.find(filter).sort({ razaoSocial: 1, _id: 1 }).skip(query.offset).limit(query.limit).lean() as Promise<IClient[]>])
    const [rules, settings, branches, sellers, cidades] = await Promise.all([
        getPurchaseRules(ctx.companyId),
        getReturnSettings(ctx.companyId),
        Branch.find({ companyId: ctx.companyId, _id: { $in: rows.flatMap((client) => (client.filialId ? [client.filialId] : [])) } }).select("nome").lean(),
        userDisplayNames(rows.map((client) => (client.vendedorId ? String(client.vendedorId) : null))),
        Client.distinct("cidade", base) as Promise<Array<string | null>>,
    ])
    const badges = await portfolioBadges(ctx.companyId, rows, settings, now)
    const branchNames = new Map(branches.map((branch) => [String(branch._id), branch.nome as string]))
    const items = rows.map((client) => {
        const id = String(client._id)
        const vendedorId = client.vendedorId ? String(client.vendedorId) : null
        const badge = badges.get(id)
        return {
            id,
            razaoSocial: client.razaoSocial,
            nomeFantasia: client.nomeFantasia ?? null,
            cidade: client.cidade ?? "",
            uf: client.uf ?? "",
            filialId: client.filialId ? String(client.filialId) : null,
            filialNome: client.filialId ? (branchNames.get(String(client.filialId)) ?? null) : null,
            vendedorId,
            vendedorNome: vendedorId ? (sellers.get(vendedorId) ?? null) : null,
            situacaoCompra: clientPurchaseStatus(rules, client.filialId, client.ultimaCompraEm, now),
            ultimaCompraEm: client.ultimaCompraEm ? new Date(client.ultimaCompraEm).toISOString() : null,
            cobertura: badge?.cobertura ?? null,
            voltaAoBolsaoEm: badge?.voltaAoBolsaoEm ?? null,
            semVendaVoltaEm: badge?.semVendaVoltaEm ?? null,
        }
    })
    const end = query.offset + rows.length
    const cityOptions = [...new Set(cidades.filter((cidade): cidade is string => Boolean(cidade?.trim())))].sort((a, b) => a.localeCompare(b, "pt-BR"))
    return { items, total, nextOffset: end < total ? end : null, cidades: cityOptions, faixaEmRisco, devolucaoAtiva, podeVerBolsao: ctx.can("conversations.bolsao") }
}

/** "Selecionar todos do filtro": os ids da lista (até `PORTFOLIO_SELECTION_MAX`). */
export async function listPortfoliosClientIds(ctx: CompanyContext, query: PortfoliosClientsQuery, now: Date = new Date()): Promise<{ ids: string[]; total: number }> {
    await dbConnect()
    const { filter } = await listFilter(ctx, query, now)
    const rows = await Client.find(filter).sort({ razaoSocial: 1, _id: 1 }).limit(PORTFOLIO_SELECTION_MAX).select("_id").lean()
    return { ids: rows.map((row) => String(row._id)), total: await Client.countDocuments(filter) }
}
