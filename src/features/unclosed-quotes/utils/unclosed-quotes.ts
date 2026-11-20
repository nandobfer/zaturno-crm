import { addDays, format, parseISO } from "date-fns"
import { OPEN_STAGES, type LeadStage } from "@/features/funnel/constants"
import { brasiliaDay } from "@/features/offers/constants"
import { reasonKeyOf, UNCLOSED_PERIOD_SHORTCUT_DAYS, type UnclosedReason, type UnclosedSituation } from "../constants"
import type { UnclosedQuoteFilter } from "../schemas"

/**
 * Regra comum da cotação não fechada (GO-DEV-968, issue #244) — módulo PURO, sem I/O.
 *
 * Uma cotação aberta e já enviada é NÃO FECHADA quando:
 * - **Perdida**: o lead está em Perdido e foi marcado depois do envio (`ultimaMovimentacaoEm`); o motivo é o
 *   `motivoPerda` do lead; ou
 * - **Vencida**: a validade passou e o lead segue em andamento (Prospecção, Lead ou Venda quente). Sem
 *   nenhuma validade, nunca é Vencida (só Perdida).
 * E o cliente NÃO saiu da visão: converteu uma cotação depois do envio ou comprou no mês do envio ou depois
 * (o histórico de compras é mensal). A saída vale por cotação.
 */

const OPEN = new Set<LeadStage>(OPEN_STAGES)

export interface UnclosedLeadInfo {
    etapa: LeadStage
    /** Última mudança de etapa: para Perdido, é quando o lead foi marcado como perdido. */
    ultimaMovimentacaoEm: Date
    motivoPerda: string | null
}

/** Cotação aberta que já foi enviada, com os fatos que a regra precisa. */
export interface UnclosedQuoteInput {
    quoteId: string
    leadId: string
    clientId: string
    total: number
    /** Produtos dos itens; item antigo sem `productId` não entra. */
    productIds: string[]
    /** Envio mais recente (cotação ou proposta), sem os que falharam. */
    enviadaEm: Date
    validaAte: Date | null
    lead: UnclosedLeadInfo
}

export interface UnclosedQuote extends Omit<UnclosedQuoteInput, "lead"> {
    situacao: UnclosedSituation
    /** Só nas Perdidas. */
    motivo: UnclosedReason | null
    motivoTexto: string | null
}

/** Situação da cotação no dia `now`, ou `null` quando ela não conta. */
export function classifyQuote(input: UnclosedQuoteInput, now: Date): UnclosedQuote | null {
    const { lead, ...rest } = input
    if (lead.etapa === "perdido") {
        if (new Date(lead.ultimaMovimentacaoEm).getTime() < input.enviadaEm.getTime()) return null
        return { ...rest, situacao: "perdida", motivo: reasonKeyOf(lead.motivoPerda), motivoTexto: lead.motivoPerda?.trim() || null }
    }
    if (OPEN.has(lead.etapa) && input.validaAte && input.validaAte.getTime() < now.getTime()) return { ...rest, situacao: "vencida", motivo: null, motivoTexto: null }
    return null
}

/** Mês (`AAAA-MM`, Brasília) de uma data. */
export const monthOf = (value: Date | string): string => brasiliaDay(value).slice(0, 7)

export interface ClientExitFacts {
    /** Conversão mais recente do cliente (cotação aceita, qualquer lead). */
    aceitaEm: Date | null
    /** Mês (`AAAA-MM`) da compra mais recente no histórico; `null` sem compra ou sem histórico. */
    ultimaCompraMes: string | null
}

/** O cliente sai da visão desta cotação: converteu depois do envio ou comprou no mês do envio ou depois. */
export function clientExits(enviadaEm: Date, facts: ClientExitFacts): boolean {
    if (facts.aceitaEm && new Date(facts.aceitaEm).getTime() > enviadaEm.getTime()) return true
    return Boolean(facts.ultimaCompraMes && facts.ultimaCompraMes >= monthOf(enviadaEm))
}

/** Recortes com o período resolvido em datas (`yyyy-MM-dd`, Brasília) no dia do cálculo. */
export interface ResolvedUnclosedFilter {
    situacoes: readonly UnclosedSituation[]
    motivos: readonly UnclosedReason[]
    productIds: readonly string[]
    valor: { de: number | null; ate: number | null } | null
    de: string | null
    ate: string | null
}

/** Período relativo ("Últimos 90 dias") calculado em `today`; sem período, qualquer data. */
export function resolveUnclosedFilter(filter: UnclosedQuoteFilter | null | undefined, today: string): ResolvedUnclosedFilter {
    const periodo = filter?.periodo
    let de: string | null = null
    let ate: string | null = null
    if (periodo?.atalho) {
        de = format(addDays(parseISO(today), -UNCLOSED_PERIOD_SHORTCUT_DAYS[periodo.atalho]), "yyyy-MM-dd")
        ate = today
    } else if (periodo?.de || periodo?.ate) {
        de = periodo.de ?? null
        ate = periodo.ate ?? null
    }
    const valor = filter?.valor && (filter.valor.de !== null || filter.valor.ate !== null) ? filter.valor : null
    return { situacoes: filter?.situacoes ?? [], motivos: filter?.motivos ?? [], productIds: filter?.productIds ?? [], valor, de, ate }
}

/** A cotação atende a TODOS os recortes ao mesmo tempo. Motivo escolhido deixa as Vencidas de fora. */
export function matchesUnclosedFilter(quote: UnclosedQuote, filter: ResolvedUnclosedFilter): boolean {
    if (filter.situacoes.length && !filter.situacoes.includes(quote.situacao)) return false
    if (filter.motivos.length && (quote.situacao !== "perdida" || !quote.motivo || !filter.motivos.includes(quote.motivo))) return false
    if (filter.productIds.length && !quote.productIds.some((id) => filter.productIds.includes(id))) return false
    if (filter.valor) {
        if (filter.valor.de !== null && quote.total < filter.valor.de) return false
        if (filter.valor.ate !== null && quote.total > filter.valor.ate) return false
    }
    if (filter.de || filter.ate) {
        const sent = brasiliaDay(quote.enviadaEm)
        if (filter.de && sent < filter.de) return false
        if (filter.ate && sent > filter.ate) return false
    }
    return true
}

/** Clientes com ao menos UMA cotação que atende aos recortes. */
export function clientsMatching(porCliente: ReadonlyMap<string, readonly UnclosedQuote[]>, filter: ResolvedUnclosedFilter): Set<string> {
    const clients = new Set<string>()
    for (const [clientId, quotes] of porCliente) if (quotes.some((quote) => matchesUnclosedFilter(quote, filter))) clients.add(clientId)
    return clients
}

/** Cotações por lead que atendem aos recortes, da mais recente para a mais antiga. */
export function quotesByLead(porCliente: ReadonlyMap<string, readonly UnclosedQuote[]>, filter: ResolvedUnclosedFilter): Map<string, UnclosedQuote[]> {
    const byLead = new Map<string, UnclosedQuote[]>()
    for (const quotes of porCliente.values()) {
        for (const quote of quotes) {
            if (!matchesUnclosedFilter(quote, filter)) continue
            byLead.set(quote.leadId, [...(byLead.get(quote.leadId) ?? []), quote])
        }
    }
    for (const [leadId, quotes] of byLead) byLead.set(leadId, [...quotes].sort((a, b) => b.enviadaEm.getTime() - a.enviadaEm.getTime() || b.quoteId.localeCompare(a.quoteId)))
    return byLead
}
