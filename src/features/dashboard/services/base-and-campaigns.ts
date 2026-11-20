import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import type { CompanyContext } from "@/lib/auth/context"
import type { DashboardQuery } from "../schemas"
import type { BaseDto } from "../types"
import { resolvePeriod } from "../utils/period"
import { indicator } from "../utils/trend"

/**
 * "Base" (Diretoria — só agregados, sem nome/documento, FR-068). "Campanhas" (FR-069) fica em
 * `campaigns-dashboard.ts`.
 */

async function clientFilter(ctx: CompanyContext, permission: "dashboard.base" | "dashboard.campaigns", query: DashboardQuery) {
    const and: Record<string, unknown>[] = [await ctx.scopedFilter(permission, { filial: "filialId" })]
    if (query.filial?.length) and.push({ filialId: { $in: query.filial.map((id) => new Types.ObjectId(id)) } })
    return { $and: and }
}

export async function base(ctx: CompanyContext, query: DashboardQuery, now = new Date()): Promise<BaseDto> {
    await dbConnect()
    const period = resolvePeriod(query, now)
    const filter = await clientFilter(ctx, "dashboard.base", query)
    const clients = await Client.find(filter).select("_id filialId optOut createdAt").lean()
    const ids = clients.map((client) => client._id)
    const withWhatsapp = new Set((await Contact.find({ companyId: ctx.companyId, clientId: { $in: ids }, whatsappValido: true, arquivadoEm: null }).select("clientId").lean()).map((c) => String(c.clientId)))
    const createdAt = (client: (typeof clients)[number]) => (client as { createdAt?: Date }).createdAt
    const created = (inicio: Date | null, fim: Date) =>
        clients.filter((client) => {
            const at = createdAt(client)
            return at && (!inicio || at >= inicio) && at <= fim
        }).length
    const optOut = clients.filter((client) => client.optOut).length
    const branches = await Branch.find({ companyId: ctx.companyId }).select("_id nome").lean()
    const byBranch = new Map<string, number>()
    for (const client of clients) byBranch.set(String(client.filialId), (byBranch.get(String(client.filialId)) ?? 0) + 1)
    return {
        clientes: clients.length,
        novosClientes: indicator(created(period.inicio, period.fim), period.anterior ? created(period.anterior.inicio, period.anterior.fim) : null),
        comWhatsapp: withWhatsapp.size,
        optOut,
        taxaOptOut: clients.length ? Math.round((optOut / clients.length) * 1000) / 10 : null,
        naoIdentificados: await Contact.countDocuments({ companyId: ctx.companyId, clientId: null }),
        // Opt-out vence: cliente em opt-out não é alcançável, mesmo com WhatsApp.
        alcance: {
            alcancaveis: clients.filter((client) => !client.optOut && withWhatsapp.has(String(client._id))).length,
            optOut,
            semWhatsapp: clients.filter((client) => !client.optOut && !withWhatsapp.has(String(client._id))).length,
        },
        porFilial: branches.filter((branch) => byBranch.has(String(branch._id))).map((branch) => ({ filialId: String(branch._id), nome: branch.nome, clientes: byBranch.get(String(branch._id))! })),
    }
}
