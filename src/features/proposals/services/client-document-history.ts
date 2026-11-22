import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Lead } from "@/lib/db/models/Lead"
import { Proposal, type IProposal } from "@/lib/db/models/Proposal"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import { User } from "@/lib/db/models/User"
import { AuthorizationError } from "@/lib/auth/errors"
import type { CompanyContext } from "@/lib/auth/context"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { findScopedClient } from "@/features/clients/services/client-access"
import { leadScopeFilter } from "@/features/funnel/services/lead-access"
import { quoteLabel } from "@/features/funnel/utils/quote-code"
import { isAcceptedItem } from "@/features/funnel/utils/quote-items"
import type { ClientDocumentDto, ClientProposalDto, ClientQuoteDto, ClientQuoteSituation, DocumentCancellationDto } from "../types"
import { toProposalDto } from "./proposal-dto"
import { latestVersions } from "./proposal-service"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"

/**
 * Histórico de documentos do cliente (aba "Cotações e propostas" da página do cliente): as
 * COTAÇÕES (`quotes.view`) e as PROPOSTAS (`proposals.view`) de todos os leads do cliente, cada tipo
 * só dos leads no escopo da sua permissão (filial e carteira, como no funil), mais recentes
 * primeiro. Cliente fora do escopo de clientes → 404 genérica. A situação da cotação e a causa do
 * cancelamento (da cotação e das propostas ligadas) são calculadas aqui.
 */

const AGENT_NAME = SALES_AGENT_NAME

type LeadRow = { _id: Types.ObjectId; etapa: string; motivoPerda?: string | null }
type AcceptedRow = Pick<IQuote, "_id" | "leadId" | "codigo" | "aceitaEm">

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null)
const round2 = (value: number) => Math.round(value * 100) / 100
const labelOf = (quote: Pick<IQuote, "_id" | "codigo">) => quoteLabel({ codigo: quote.codigo ?? null, id: String(quote._id) })

async function scopedLeads(ctx: CompanyContext, clientId: Types.ObjectId, key: PermissionKey): Promise<LeadRow[]> {
    if (!ctx.can(key)) return []
    return (await Lead.find({ ...(await leadScopeFilter(ctx, key)), clientId }).select("_id etapa motivoPerda").lean()) as LeadRow[]
}

/** Situação da cotação no histórico: aberta de lead Perdido conta como Reprovada (CA-02). */
export function quoteSituationOf(quote: Pick<IQuote, "status">, lead: Pick<LeadRow, "etapa"> | undefined): ClientQuoteSituation {
    if (quote.status === "cancelada") return "cancelada"
    if (quote.status === "aceita") return "aprovada"
    return lead?.etapa === "perdido" ? "reprovada" : "aguardando"
}

/** Total exibido: na aceita, só os itens que o cliente levou (sem a marcação, a cotação inteira). */
export function quoteHistoryTotal(quote: Pick<IQuote, "status" | "total" | "itens">): number {
    if (quote.status !== "aceita" || !quote.itens?.length) return quote.total
    return round2(quote.itens.filter(isAcceptedItem).reduce((sum, item) => sum + item.subtotal, 0))
}

/** A cotação aceita na conversão que cancelou esta: a do mesmo lead aceita no mesmo momento (ou a mais próxima). */
function acceptedFor(quote: Pick<IQuote, "leadId" | "canceladaEm">, accepted: readonly AcceptedRow[]): AcceptedRow | null {
    const candidates = accepted.filter((row) => String(row.leadId) === String(quote.leadId))
    if (candidates.length === 0) return null
    const at = quote.canceladaEm ? new Date(quote.canceladaEm).getTime() : 0
    return candidates.reduce((best, row) => (Math.abs(new Date(row.aceitaEm ?? 0).getTime() - at) < Math.abs(new Date(best.aceitaEm ?? 0).getTime() - at) ? row : best))
}

type CancelledQuote = Pick<IQuote, "_id" | "leadId" | "status" | "canceladaEm" | "cancelamentoOrigem" | "canceladaPor" | "canceladaEtapa" | "updatedAt">

function cancellationOf(quote: CancelledQuote, accepted: readonly AcceptedRow[], quoteLeads: ReadonlySet<string>): DocumentCancellationDto | null {
    if (quote.status !== "cancelada") return null
    const origem = quote.cancelamentoOrigem ?? null
    // O código da aceita só aparece quando o lead dela está no escopo de cotações de quem vê.
    const aceita = origem === "conversao" && quoteLeads.has(String(quote.leadId)) ? acceptedFor(quote, accepted) : null
    return {
        origem,
        em: iso(quote.canceladaEm ?? quote.updatedAt) ?? new Date(0).toISOString(),
        por: quote.canceladaPor?.nome ?? null,
        etapa: quote.canceladaEtapa ?? null,
        cotacaoAceita: aceita ? labelOf(aceita) : null,
    }
}

async function userNames(authIds: string[]): Promise<Map<string, string>> {
    if (authIds.length === 0) return new Map()
    const rows = (await User.find({ authId: { $in: authIds } }).select("authId nome").lean()) as Array<{ authId: string; nome?: string | null }>
    return new Map(rows.filter((row) => row.nome).map((row) => [row.authId, row.nome as string]))
}

async function branchNames(companyId: string, ids: Array<Types.ObjectId | null | undefined>): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id): id is Types.ObjectId => Boolean(id)).map(String))]
    if (unique.length === 0) return new Map()
    const rows = (await Branch.find({ _id: { $in: unique }, companyId }).select("_id nome").lean()) as Array<{ _id: Types.ObjectId; nome?: string }>
    return new Map(rows.filter((row) => row.nome).map((row) => [String(row._id), row.nome as string]))
}

/** O último envio que chegou (ou está chegando) ao cliente: envio com falha não conta. */
export function lastDelivered<T extends { status: string }>(envios: readonly T[] | undefined): T | null {
    const ok = (envios ?? []).filter((envio) => envio.status !== "falha")
    return ok[ok.length - 1] ?? null
}

export async function listClientDocuments(ctx: CompanyContext, clientId: string): Promise<ClientDocumentDto[]> {
    if (!ctx.can("clients.view")) throw new AuthorizationError(403)
    if (!ctx.can("quotes.view") && !ctx.can("proposals.view")) throw new AuthorizationError(403)
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const quoteLeads = await scopedLeads(ctx, client._id, "quotes.view")
    const proposalLeads = await scopedLeads(ctx, client._id, "proposals.view")
    const quoteLeadIds = new Set(quoteLeads.map((lead) => String(lead._id)))
    const leadById = new Map(quoteLeads.map((lead) => [String(lead._id), lead]))

    const quotes = quoteLeads.length
        ? ((await Quote.find({ companyId: ctx.companyId, clientId: client._id, leadId: { $in: quoteLeads.map((lead) => lead._id) } })
              .sort({ createdAt: -1 })
              .lean()) as IQuote[])
        : []
    const proposals = proposalLeads.length
        ? ((await Proposal.find({ companyId: ctx.companyId, clientId: client._id, leadId: { $in: proposalLeads.map((lead) => lead._id) } })
              .sort({ createdAt: -1 })
              .lean()) as IProposal[])
        : []

    // Cotações de origem das propostas (estado calculado e causa do cancelamento).
    const originIds = [...new Set(proposals.map((row) => String(row.quoteId)))]
    const origins = originIds.length
        ? ((await Quote.find({ companyId: ctx.companyId, _id: { $in: originIds } })
              .select("_id leadId codigo status itensAlteradosEm canceladaEm cancelamentoOrigem canceladaPor canceladaEtapa updatedAt")
              .lean()) as Array<CancelledQuote & Pick<IQuote, "codigo" | "itensAlteradosEm">>)
        : []
    const originById = new Map(origins.map((row) => [String(row._id), row]))

    const conversionLeads = [...quotes, ...origins].filter((row) => row.status === "cancelada" && row.cancelamentoOrigem === "conversao").map((row) => row.leadId)
    const accepted = conversionLeads.length
        ? ((await Quote.find({ companyId: ctx.companyId, leadId: { $in: conversionLeads }, status: "aceita" }).select("_id leadId codigo aceitaEm").lean()) as AcceptedRow[])
        : []

    const names = await userNames([...new Set(quotes.filter((quote) => quote.origem !== "agente" && quote.createdBy).map((quote) => quote.createdBy as string))])
    const branches = await branchNames(ctx.companyId, [...(quotes.some((quote) => !quote.filialVenda) ? [client.filialId] : []), ...proposals.map((row) => row.filialId)])
    const clientBranch = client.filialId ? (branches.get(String(client.filialId)) ?? null) : null

    const quoteDtos: ClientQuoteDto[] = quotes.map((quote) => {
        const lead = leadById.get(String(quote.leadId))
        const situacao = quoteSituationOf(quote, lead)
        const last = lastDelivered(quote.envios)
        const criadaPor = quote.origem === "agente" ? AGENT_NAME : (names.get(quote.createdBy ?? "") ?? null)
        return {
            tipo: "cotacao",
            id: String(quote._id),
            leadId: String(quote.leadId),
            documentoKey: `cotacao:${String(quote._id)}`,
            filialNome: quote.filialVenda?.nome ?? clientBranch,
            enviadaEm: last ? new Date(last.em).toISOString() : null,
            vencimento: iso(last?.validaAte),
            responsavelNome: last ? (last.userId ? last.userNome : AGENT_NAME) : criadaPor,
            naoEnviada: !last,
            codigo: labelOf(quote),
            situacao,
            motivoPerda: situacao === "reprovada" ? (lead?.motivoPerda ?? null) : null,
            montadaPeloAgente: quote.origem === "agente",
            total: quoteHistoryTotal(quote),
            itens: quote.itens?.length ?? 0,
            ultimoEnvio: last ? { id: String(last._id), status: last.status, contatoNome: last.contatoNome, em: new Date(last.em).toISOString() } : null,
            criadaEm: iso(quote.createdAt) ?? new Date(0).toISOString(),
            criadaPor,
            cancelamento: cancellationOf(quote, accepted, quoteLeadIds),
        }
    })

    const latest = latestVersions(proposals)
    const now = new Date()
    const proposalDtos: ClientProposalDto[] = proposals.map((row) => {
        const origin = originById.get(String(row.quoteId)) ?? null
        const dto = toProposalDto(row, origin, latest.get(String(row.quoteId)) ?? row.versao, now)
        const cause = origin ? cancellationOf(origin, accepted, quoteLeadIds) : null
        const last = lastDelivered(dto.envios)
        return {
            ...dto,
            tipo: "proposta",
            leadId: String(row.leadId),
            documentoKey: `proposta:${String(row.quoteId)}`,
            filialNome: row.filialId ? (branches.get(String(row.filialId)) ?? null) : null,
            enviadaEm: last?.em ?? null,
            vencimento: dto.validaAte,
            responsavelNome: last?.userNome ?? dto.criadaPor,
            naoEnviada: !last,
            cancelamento: dto.cancelada
                ? {
                      ...(cause ?? { origem: null, em: iso(row.canceladaEm) ?? dto.criadaEm, por: null, etapa: null, cotacaoAceita: null }),
                      cotacao: origin ? labelOf(origin) : quoteLabel({ codigo: null, id: String(row.quoteId) }),
                  }
                : null,
        }
    })

    return [...quoteDtos, ...proposalDtos].sort((a, b) => b.criadaEm.localeCompare(a.criadaEm))
}
