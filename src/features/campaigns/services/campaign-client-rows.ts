import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { CampaignRecipient, type ICampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Client } from "@/lib/db/models/Client"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import { Offer } from "@/lib/db/models/Offer"
import { Product } from "@/lib/db/models/Product"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import { isAcceptedItem } from "@/features/funnel/utils/quote-items"
import { Region } from "@/lib/db/models/Region"
import type { LeadStage } from "@/features/funnel/constants"
import { normalizeSearch } from "@/features/clients/utils/search"
import type { ResolvedDashboardSettings } from "@/features/dashboard-settings/services/dashboard-settings-service"
import { clientContact, type ClientContact } from "../utils/recipient-contact"

/**
 * Uma linha por cliente do público da campanha — a base comum do relatório "Por campanha" e da
 * tela de clientes da campanha. O cliente é atribuído à filial e ao vendedor do LEAD da campanha
 * (sem lead: filial do cliente e vendedor do envio); a regional vem da filial.
 * - Convertido pela cotação: lead da campanha em Convertido com cotação ACEITA; valor = soma das
 *   aceitas; dia = quando o lead foi para Convertido (evento do funil).
 * - Volumes: por indicador configurado, soma das quantidades (dos itens aceitos da cotação)
 *   cujo produto está numa das categorias do indicador (categoria ATUAL do produto).
 */

export interface CampaignClientRow extends ClientContact {
    clientId: string
    filialId: string | null
    regionalId: string | null
    vendedorId: string | null
    /** Escopo do CLIENTE (cadastro): usado pela tela de clientes (`clients.view`). */
    clienteFilialId: string | null
    clienteVendedorId: string | null
    leadId: string | null
    etapa: LeadStage | null
    convertido: boolean
    convertidoEm: Date | null
    valor: number
    volumes: Record<string, number>
}

export interface CampaignRowsData {
    rows: CampaignClientRow[]
    clients: Map<string, { razaoSocial: string; nomeFantasia: string | null; documento: string | null }>
    branches: Map<string, { nome: string; cidade: string; uf: string; regionalId: string | null }>
    regions: Map<string, string>
}

const str = (id: Types.ObjectId | null | undefined) => (id ? String(id) : null)

type LeanLead = Pick<ILead, "_id" | "clientId" | "filialId" | "responsavelId" | "etapa" | "campanhaOrigemId"> & { ultimaMovimentacaoEm?: Date | null }

/** Lead do cliente na campanha: o do envio; sem ele, o mais recente criado pela campanha. */
function pickLeads(recipients: ICampaignRecipient[], leads: LeanLead[]): Map<string, LeanLead> {
    const byId = new Map(leads.map((lead) => [String(lead._id), lead]))
    const result = new Map<string, LeanLead>()
    for (const recipient of recipients) {
        const lead = recipient.leadId ? byId.get(String(recipient.leadId)) : undefined
        if (lead && !result.has(String(recipient.clientId))) result.set(String(recipient.clientId), lead)
    }
    for (const lead of [...leads].reverse()) {
        const clientId = str(lead.clientId)
        if (clientId && !result.has(clientId)) result.set(clientId, lead)
    }
    return result
}

/** Item que soma volume: da cotação aceita (pela linha do lead). */
interface VolumeItem {
    key: string
    productId: string | null
    /** Itens de cotação anteriores ao `productId`: o produto vem do item da oferta. */
    offerItemId?: Types.ObjectId | null
    quantidade: number
}

/** Volume por indicador ativo de cada lead. */
async function volumesByKey(companyId: string, items: readonly VolumeItem[], settings: ResolvedDashboardSettings): Promise<Map<string, Record<string, number>>> {
    const indicators = settings.indicadoresVolume.filter((item) => item.ativo)
    const result = new Map<string, Record<string, number>>()
    if (indicators.length === 0 || items.length === 0) return result
    const missing = items.map((item) => (item.productId ? null : item.offerItemId)).filter((id): id is NonNullable<typeof id> => Boolean(id))
    const viaOffer = new Map<string, string>()
    if (missing.length) {
        const offers = await Offer.find({ companyId, "itens._id": { $in: missing } }).select("itens._id itens.productId").lean()
        for (const offer of offers) for (const item of offer.itens ?? []) viaOffer.set(String(item._id), String(item.productId))
    }
    const productOf = (item: VolumeItem) => item.productId ?? (item.offerItemId ? viaOffer.get(String(item.offerItemId)) : undefined)
    const productIds = [...new Set(items.map(productOf).filter((id): id is string => Boolean(id)))]
    const products = await Product.find({ companyId, _id: { $in: productIds.map((id) => new Types.ObjectId(id)) } }).select("categoria").lean()
    const categoryOf = new Map(products.map((product) => [String(product._id), normalizeSearch(product.categoria ?? "")]))
    const sets = indicators.map((indicator) => ({ id: indicator.id, categorias: new Set(indicator.categorias.map(normalizeSearch)) }))

    for (const item of items) {
        const productId = productOf(item)
        const categoria = productId ? categoryOf.get(productId) : undefined
        if (!categoria) continue
        const totals = result.get(item.key) ?? {}
        for (const indicator of sets) if (indicator.categorias.has(categoria)) totals[indicator.id] = (totals[indicator.id] ?? 0) + item.quantidade
        result.set(item.key, totals)
    }
    return result
}

const quoteVolumeItems = (quotes: readonly IQuote[]): VolumeItem[] =>
    quotes.flatMap((quote) => quote.itens.filter(isAcceptedItem).map((item) => ({ key: String(quote.leadId), productId: item.productId ? String(item.productId) : null, offerItemId: item.offerItemId ?? null, quantidade: item.quantidade ?? 0 })))

export async function loadCampaignClientRows(companyId: string, campaignId: Types.ObjectId, settings: ResolvedDashboardSettings, now = new Date()): Promise<CampaignRowsData> {
    await dbConnect()
    const recipients = (await CampaignRecipient.find({ companyId, campaignId })
        .select("clientId responsavelId status enviadoEm falha respondeuEm leadId")
        .lean()) as ICampaignRecipient[]
    const leadIds = [...new Set(recipients.map((recipient) => str(recipient.leadId)).filter((id): id is string => Boolean(id)))].map((id) => new Types.ObjectId(id))
    const [leads, clients] = await Promise.all([
        Lead.find({ companyId, $or: [{ _id: { $in: leadIds } }, { campanhaOrigemId: campaignId }] })
            .select("clientId filialId responsavelId etapa campanhaOrigemId ultimaMovimentacaoEm")
            .sort({ _id: 1 })
            .lean() as Promise<LeanLead[]>,
        Client.find({ companyId, _id: { $in: [...new Set(recipients.map((recipient) => String(recipient.clientId)))].map((id) => new Types.ObjectId(id)) } })
            .select("razaoSocial nomeFantasia documento filialId vendedorId")
            .lean(),
    ])
    const leadOf = pickLeads(recipients, leads)
    const converted = [...leadOf.values()].filter((lead) => lead.etapa === "convertido").map((lead) => lead._id)
    const [quotes, events, branchDocs, regionDocs] = await Promise.all([
        converted.length ? (Quote.find({ companyId, leadId: { $in: converted }, status: "aceita" }).select("leadId total itens").lean() as Promise<IQuote[]>) : Promise.resolve([] as IQuote[]),
        converted.length ? LeadEvent.find({ companyId, leadId: { $in: converted }, tipo: "etapa", para: "convertido" }).select("leadId em").sort({ em: -1 }).lean() : Promise.resolve([]),
        Branch.find({ companyId }).select("nome cidade uf regionalId").lean(),
        Region.find({ companyId }).select("nome").lean(),
    ])
    const volumes = await volumesByKey(companyId, quoteVolumeItems(quotes), settings)
    const accepted = new Map<string, number>()
    for (const quote of quotes) accepted.set(String(quote.leadId), (accepted.get(String(quote.leadId)) ?? 0) + (quote.total ?? 0))
    const convertedAt = new Map<string, Date>()
    for (const event of events) if (!convertedAt.has(String(event.leadId))) convertedAt.set(String(event.leadId), event.em)
    const branches = new Map(branchDocs.map((branch) => [String(branch._id), { nome: branch.nome, cidade: branch.cidade ?? "", uf: branch.uf ?? "", regionalId: str(branch.regionalId) }]))
    const clientById = new Map(clients.map((client) => [String(client._id), client]))

    const byClient = new Map<string, ICampaignRecipient[]>()
    for (const recipient of recipients) byClient.set(String(recipient.clientId), [...(byClient.get(String(recipient.clientId)) ?? []), recipient])

    const rows: CampaignClientRow[] = []
    for (const [clientId, sends] of byClient) {
        const client = clientById.get(clientId)
        if (!client) continue
        const lead = leadOf.get(clientId)
        const leadId = lead ? String(lead._id) : null
        const filialId = str(lead?.filialId) ?? str(client.filialId)
        const byQuote = Boolean(lead && lead.etapa === "convertido" && leadId && accepted.has(leadId))
        rows.push({
            ...clientContact(sends.map((send) => ({ status: send.status, enviadoEm: send.enviadoEm ?? null, falha: send.falha as { metaCode?: number | null } | null, respondeuEm: send.respondeuEm ?? null })), now, settings.prazoNaoEntregueHoras),
            clientId,
            filialId,
            regionalId: filialId ? (branches.get(filialId)?.regionalId ?? null) : null,
            vendedorId: lead ? str(lead.responsavelId) : (str(sends.find((send) => send.responsavelId)?.responsavelId) ?? null),
            clienteFilialId: str(client.filialId),
            clienteVendedorId: str(client.vendedorId),
            leadId,
            etapa: lead?.etapa ?? null,
            convertido: byQuote,
            convertidoEm: byQuote && leadId ? (convertedAt.get(leadId) ?? lead?.ultimaMovimentacaoEm ?? null) : null,
            valor: byQuote && leadId ? (accepted.get(leadId) ?? 0) : 0,
            volumes: byQuote && leadId ? (volumes.get(leadId) ?? {}) : {},
        })
    }
    return {
        rows,
        clients: new Map(clients.map((client) => [String(client._id), { razaoSocial: client.razaoSocial, nomeFantasia: client.nomeFantasia ?? null, documento: client.documento ?? null }])),
        branches,
        regions: new Map(regionDocs.map((region) => [String(region._id), region.nome])),
    }
}
