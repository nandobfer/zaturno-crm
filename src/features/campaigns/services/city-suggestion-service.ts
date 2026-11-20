import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import type { CompanyContext } from "@/lib/auth/context"
import { normalizeText } from "@/lib/constants/ufs"
import type { CitySuggestionsQuery } from "../schemas"
import type { CitySuggestion } from "../types"
import { scopedFiliais } from "./audience-service"

export const CITY_SUGGESTION_LIMIT = 10

/**
 * Cidades dos clientes da empresa (no escopo `filial` de campanhas) cujo nome contém o termo,
 * sem acento/caixa. UFs escolhidas no segmento vêm primeiro; depois, mais clientes primeiro.
 */
export async function suggestCities(ctx: CompanyContext, query: CitySuggestionsQuery): Promise<CitySuggestion[]> {
    const allowed = await scopedFiliais(ctx)
    if (allowed && allowed.length === 0) return []
    await dbConnect()
    const match: Record<string, unknown> = { companyId: new Types.ObjectId(ctx.companyId), cidade: { $nin: ["", null] } }
    if (allowed) match.filialId = { $in: allowed.map((id) => new Types.ObjectId(id)) }
    const groups = await Client.aggregate<{ _id: { cidade: string; uf: string }; clientes: number }>([
        { $match: match },
        { $group: { _id: { cidade: "$cidade", uf: "$uf" }, clientes: { $sum: 1 } } },
    ])
    const term = normalizeText(query.q)
    const preferred = new Set(query.ufs)
    return groups
        .filter((group) => normalizeText(group._id.cidade).includes(term))
        .map((group) => ({ cidade: group._id.cidade, uf: group._id.uf ?? "", clientes: group.clientes }))
        .sort((a, b) => Number(preferred.has(b.uf)) - Number(preferred.has(a.uf)) || b.clientes - a.clientes || a.cidade.localeCompare(b.cidade, "pt-BR"))
        .slice(0, CITY_SUGGESTION_LIMIT)
}
