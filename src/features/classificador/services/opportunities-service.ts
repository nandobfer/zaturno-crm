import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client, type IClient } from "@/lib/db/models/Client"
import type { CompanyContext } from "@/lib/auth/context"
import { DomainError } from "@/lib/auth/company-route"
import { CLIENT_SCOPE_FIELDS, withoutUnassignedClients } from "@/features/clients/services/client-access"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { DUE_STATUSES, NO_CLASS } from "../constants"
import type { OpportunitiesQuery } from "../schemas"
import type { OpportunitiesResponse } from "../types"
import { badgeOf, classFilter } from "../utils/client-classificador"
import { loadClassificador } from "./settings-store"

/**
 * Agente Classificador › Oportunidades (`classificador.opportunities`): clientes no Momento de recompra ou
 * Atrasados, da melhor classe para a pior e, dentro dela, pela nota. Escopo de filial e carteira:
 * vendedor vê a própria carteira, gerente as filiais dele, Diretoria e Admin a empresa toda.
 */

export const classificadorOffError = () => new DomainError(409, "O Agente Classificador está desligado nesta empresa.", "CLASSIFICADOR_OFF")

export async function listOpportunities(ctx: CompanyContext, query: OpportunitiesQuery): Promise<OpportunitiesResponse> {
    await dbConnect()
    const settings = await loadClassificador(ctx.companyId)
    if (!settings.ativo) throw classificadorOffError()
    const scoped = await ctx.scopedFilter("classificador.opportunities", CLIENT_SCOPE_FIELDS)
    const base = ctx.can("conversations.bolsao") ? scoped : withoutUnassignedClients(scoped)
    const known = new Set(settings.classes.map((item) => item.id))
    const and: Record<string, unknown>[] = [base, { "classificador.recompra": { $in: query.recompra?.length ? query.recompra : [...DUE_STATUSES] } }]
    if (query.filial?.length) and.push({ filialId: { $in: query.filial.map((id) => new Types.ObjectId(id)) } })
    if (query.vendedor?.length) and.push({ vendedorId: { $in: query.vendedor.map((id) => new Types.ObjectId(id)) } })
    const filterWithoutClass = { $and: and }
    const byClass = query.classe?.length ? classFilter(query.classe, known) : null
    const filter = byClass ? { $and: [...and, byClass] } : filterWithoutClass
    const [rows, total, totals] = await Promise.all([
        Client.find(filter).sort({ "classificador.classeNotaMin": -1, "classificador.nota": -1, _id: 1 }).skip(query.offset).limit(query.limit).lean() as Promise<IClient[]>,
        Client.countDocuments(filter),
        Client.aggregate<{ _id: { classe: Types.ObjectId | null; recompra: string }; total: number }>([{ $match: filter }, { $group: { _id: { classe: "$classificador.classeId", recompra: "$classificador.recompra" }, total: { $sum: 1 } } }]),
    ])
    const [branches, sellers] = await Promise.all([
        Branch.find({ companyId: ctx.companyId, _id: { $in: rows.flatMap((client) => (client.filialId ? [client.filialId] : [])) } }).select("nome").lean() as Promise<Array<{ _id: Types.ObjectId; nome: string }>>,
        userDisplayNames(rows.map((client) => client.vendedorId ?? null)),
    ])
    const branchNames = new Map(branches.map((branch) => [String(branch._id), branch.nome]))
    const totalsByClass = new Map<string, { momento: number; atrasado: number }>()
    for (const row of totals) {
        const key = row._id.classe && known.has(String(row._id.classe)) ? String(row._id.classe) : NO_CLASS
        const entry = totalsByClass.get(key) ?? { momento: 0, atrasado: 0 }
        if (row._id.recompra === "momento") entry.momento += row.total
        if (row._id.recompra === "atrasado") entry.atrasado += row.total
        totalsByClass.set(key, entry)
    }
    const frequency = (client: IClient) => (settings.recompra.periodoMeses === 24 ? client.frequenciaCompra24mDias : client.frequenciaCompra12mDias) ?? null
    const end = query.offset + rows.length
    return {
        items: rows.map((client) => {
            const badge = badgeOf(client.classificador, settings.classes)
            return {
                id: String(client._id),
                razaoSocial: client.razaoSocial,
                classe: badge.classe,
                nota: badge.nota,
                recompra: badge.recompra,
                vendedorNome: client.vendedorId ? (sellers.get(String(client.vendedorId)) ?? null) : null,
                filialNome: client.filialId ? (branchNames.get(String(client.filialId)) ?? null) : null,
                ultimaCompraEm: client.ultimaCompraEm ? new Date(client.ultimaCompraEm).toISOString() : null,
                frequenciaMediaDias: frequency(client),
                proximaCompraEm: badge.proximaCompraEm,
            }
        }),
        total,
        nextOffset: end < total ? end : null,
        totais: [...settings.classes.map((item) => item.id), NO_CLASS].filter((id) => totalsByClass.has(id)).map((id) => ({ classeId: id, ...totalsByClass.get(id)! })),
        classes: settings.classes,
    }
}
