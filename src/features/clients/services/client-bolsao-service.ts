import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Conversation } from "@/lib/db/models/Conversation"
import { PortfolioRequest } from "@/lib/db/models/PortfolioRequest"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { ClientBolsaoQuery } from "../schemas"
import type { ClientBolsaoItemDto, ClientBolsaoResponse } from "../types"
import { clientBolsaoReasonLabel, type ClientBolsaoMotivo } from "../utils/client-bolsao"
import { CLIENT_SCOPE_FIELDS } from "./client-access"
import { clientSearchFilter } from "./client-search"
import { clientPurchaseStatus, getPurchaseRules } from "./purchase-status-service"

/**
 * Bolsão de clientes (issue #50): os clientes SEM DONO (`vendedorId` nulo) das filiais do usuário
 * (sem filial restrita, a empresa toda), para as abas Bolsão da Minha carteira e da tela Carteiras.
 * Exige "Ver o Bolsão" (`conversations.bolsao`). Ordem: primeiro quem tem conversa esperando no
 * Bolsão do Atendimento (da mais antiga para a mais nova), depois os demais pelo tempo no Bolsão.
 */

export const bolsaoForbidden = () => new DomainError(403, "Você não tem permissão para ver o Bolsão", "BOLSAO_FORBIDDEN")

/** Escopo de filial do usuário + clientes sem dono (a carteira não restringe: são os sem dono). */
async function bolsaoBaseFilter(ctx: CompanyContext): Promise<Record<string, unknown>> {
    const scoped = await ctx.scopedFilter("clients.view", { filial: CLIENT_SCOPE_FIELDS.filial })
    return { ...scoped, vendedorId: null }
}

async function screenFilters(companyId: string, query: ClientBolsaoQuery): Promise<Record<string, unknown>[]> {
    const and: Record<string, unknown>[] = []
    const search = await clientSearchFilter(companyId, query.busca)
    if (search) and.push(search)
    if (query.cidade?.length) and.push({ cidade: { $in: query.cidade } })
    if (query.filial?.length) and.push({ filialId: { $in: query.filial.map((id) => new Types.ObjectId(id)) } })
    // Sem marca (cliente ainda não migrado), conta como "Nunca teve dono".
    if (query.motivo?.length) {
        and.push({ $or: [{ "bolsao.motivo": { $in: query.motivo } }, ...(query.motivo.includes("nunca_teve_dono") ? [{ bolsao: null }] : [])] })
    }
    return and
}

/** Conversas do Bolsão do Atendimento por cliente (a mais antiga de cada um). */
async function waitingConversations(companyId: string): Promise<Map<string, { id: string; desde: Date }>> {
    const rows = await Conversation.find({ companyId, responsavelId: null, bolsaoDesde: { $ne: null }, clientId: { $ne: null } })
        .select("_id clientId bolsaoDesde")
        .sort({ bolsaoDesde: 1 })
        .lean()
    const map = new Map<string, { id: string; desde: Date }>()
    for (const row of rows) {
        const key = String(row.clientId)
        if (!map.has(key)) map.set(key, { id: String(row._id), desde: new Date(row.bolsaoDesde!) })
    }
    return map
}

const sinceOf = (client: IClient) => client.bolsao?.desde ?? (client as IClient & { updatedAt?: Date }).updatedAt ?? client._id.getTimestamp()

export async function listClientBolsao(ctx: CompanyContext, query: ClientBolsaoQuery, now: Date = new Date()): Promise<ClientBolsaoResponse> {
    if (!ctx.can("conversations.bolsao")) throw bolsaoForbidden()
    await dbConnect()
    const base = await bolsaoBaseFilter(ctx)
    const filter = { $and: [base, ...(await screenFilters(ctx.companyId, query))] }
    const waitingAll = await waitingConversations(ctx.companyId)
    const waitingIds = [...waitingAll.keys()].map((id) => new Types.ObjectId(id))

    // Com conversa esperando (poucos): em memória, da conversa mais antiga para a mais nova.
    const waiting = ((await Client.find({ $and: [filter, { _id: { $in: waitingIds } }] }).lean()) as IClient[]).sort(
        (a, b) => waitingAll.get(String(a._id))!.desde.getTime() - waitingAll.get(String(b._id))!.desde.getTime(),
    )
    const othersFilter = { $and: [filter, { _id: { $nin: waitingIds } }] }
    const othersTotal = query.esperando ? 0 : await Client.countDocuments(othersFilter)
    const total = waiting.length + othersTotal

    const page: IClient[] = waiting.slice(query.offset, query.offset + query.limit)
    const remaining = query.limit - page.length
    if (!query.esperando && remaining > 0) {
        const skip = Math.max(0, query.offset - waiting.length)
        page.push(...((await Client.find(othersFilter).sort({ "bolsao.desde": 1, _id: 1 }).skip(skip).limit(remaining).lean()) as IClient[]))
    }

    const pending = page.length
        ? await PortfolioRequest.find({ companyId: ctx.companyId, tipo: "cliente", status: "aguardando", clientId: { $in: page.map((client) => client._id) } })
              .select("clientId solicitanteId")
              .lean()
        : []
    const [rules, branches, previous, cidades] = await Promise.all([
        getPurchaseRules(ctx.companyId),
        Branch.find({ companyId: ctx.companyId, _id: { $in: page.flatMap((client) => (client.filialId ? [client.filialId] : [])) } }).select("nome").lean(),
        userDisplayNames([...page.map((client) => client.bolsao?.deUserId ?? null), ...pending.map((row) => String(row.solicitanteId))]),
        // Opções do filtro de cidade: as cidades de todo o Bolsão da pessoa (sem os filtros da tela).
        Client.distinct("cidade", base) as Promise<Array<string | null>>,
    ])
    const branchNames = new Map(branches.map((branch) => [String(branch._id), branch.nome as string]))
    const pendingByClient = new Map(pending.map((row) => [String(row.clientId), String(row.solicitanteId)]))
    const items: ClientBolsaoItemDto[] = page.map((client) => {
        const solicitanteId = pendingByClient.get(String(client._id)) ?? null
        const motivo = (client.bolsao?.motivo ?? "nunca_teve_dono") as ClientBolsaoMotivo
        const deId = client.bolsao?.deUserId ? String(client.bolsao.deUserId) : null
        const conversa = waitingAll.get(String(client._id))
        return {
            id: String(client._id),
            razaoSocial: client.razaoSocial,
            nomeFantasia: client.nomeFantasia ?? null,
            cidade: client.cidade ?? "",
            uf: client.uf ?? "",
            filialId: client.filialId ? String(client.filialId) : null,
            filialNome: client.filialId ? (branchNames.get(String(client.filialId)) ?? null) : null,
            situacaoCompra: clientPurchaseStatus(rules, client.filialId, client.ultimaCompraEm, now),
            ultimaCompraEm: client.ultimaCompraEm ? new Date(client.ultimaCompraEm).toISOString() : null,
            motivo,
            motivoTexto: clientBolsaoReasonLabel(motivo, deId ? (previous.get(deId) ?? null) : null, client.bolsao?.dias ?? null),
            desde: new Date(sinceOf(client)).toISOString(),
            conversaEsperando: conversa ? { id: conversa.id, desde: conversa.desde.toISOString() } : null,
            pedido: solicitanteId ? { solicitanteId, solicitanteNome: previous.get(solicitanteId) ?? "Vendedor sem acesso" } : null,
        }
    })
    const end = query.offset + page.length
    const cityOptions = [...new Set(cidades.filter((cidade): cidade is string => Boolean(cidade?.trim())))].sort((a, b) => a.localeCompare(b, "pt-BR"))
    return { items, total, nextOffset: end < total ? end : null, cidades: cityOptions }
}
