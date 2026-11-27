import { HANDOFF_REASON_LABELS, PLAY_LABELS, PLAYS, SEGMENTS, type HandoffReason, type Play, type PlaySituation, type Segment, type SessionStatus } from "@/features/sales-agent/constants"
import { indicator } from "./trend"
import { startOfDayBr } from "./period"
import type { AgentBranchRow, AgentCampaignSummary, AgentEvolutionPoint, AgentFunnelStep, AgentGroupStats, SalesAgentDashboardDto } from "../types"

/**
 * Regras de cálculo da aba "Agente Vendedor" (puras, sem banco). Conversão e valor convertido
 * contam SÓ as cotações do agente (montadas ou enviadas por ele) aceitas dentro da validade, pela
 * data do aceite e pelo valor aceito; cada cotação é atribuída a um atendimento, e os filtros e o
 * escopo valem sobre esse atendimento.
 */

export interface AgentSessionRow {
    id: string
    status: SessionStatus
    quoteId: string | null
    leadId: string | null
    filialId: string | null
    campanhaId: string | null
    motivo: HandoffReason | null
    destino: "vendedor" | "bolsao" | null
    segmento: Segment
    grupo: "jogadas" | "controle"
    jogadas: Array<{ jogada: Play; situacao: PlaySituation }>
    iniciadoEm: Date
    encerradoEm: Date | null
}

export interface AgentQuoteRow {
    id: string
    leadId: string | null
    total: number
    origem: "agente" | null
    aceitaEm: Date | null
    createdAt: Date | null
    envios: Array<{ em: Date; userId: string | null; validaAte: Date | null }>
}

/** Cotação atribuída ao atendimento do agente, aceita dentro da validade. */
export interface AgentConversion {
    quoteId: string
    total: number
    aceitaEm: Date
    session: AgentSessionRow
}

const DAY_MS = 86_400_000
const OFFSET_MS = -3 * 3_600_000
/** Até este número de dias, a evolução mostra um ponto por dia; acima, por semana. */
export const DAILY_MAX_DAYS = 31

const pct = (part: number, total: number): number | null => (total > 0 ? Math.round((part / total) * 1000) / 10 : null)

/** Montada pelo agente (na passagem ou ao enviar) ou com algum envio feito por ele (`userId: null`). */
export function isAgentQuote(quote: Pick<AgentQuoteRow, "origem" | "envios">): boolean {
    return quote.origem === "agente" || quote.envios.some((send) => send.userId === null)
}

/**
 * Aceita dentro da validade do ÚLTIMO envio. Envio sem prazo ou cotação nunca enviada (montada na
 * passagem) não tem validade: conta sempre.
 */
export function acceptedWithinValidity(quote: Pick<AgentQuoteRow, "aceitaEm" | "envios">): boolean {
    if (!quote.aceitaEm) return false
    const last = [...quote.envios].sort((a, b) => new Date(b.em).getTime() - new Date(a.em).getTime())[0]
    if (!last?.validaAte) return true
    return new Date(quote.aceitaEm).getTime() <= new Date(last.validaAte).getTime()
}

/**
 * Atendimento dono da cotação: o que guardou a cotação (`quoteId`) ou, sem ele, o último atendimento
 * do mesmo lead iniciado até a criação da cotação.
 */
export function attributeQuote(quote: Pick<AgentQuoteRow, "id" | "leadId" | "createdAt" | "aceitaEm">, sessions: readonly AgentSessionRow[]): AgentSessionRow | null {
    const direct = sessions.find((session) => session.quoteId === quote.id)
    if (direct) return direct
    if (!quote.leadId) return null
    const limit = new Date(quote.createdAt ?? quote.aceitaEm ?? 0).getTime()
    return (
        sessions
            .filter((session) => session.leadId === quote.leadId && new Date(session.iniciadoEm).getTime() <= limit)
            .sort((a, b) => new Date(b.iniciadoEm).getTime() - new Date(a.iniciadoEm).getTime())[0] ?? null
    )
}

/** Conversões válidas (cotação do agente, aceita na validade, com atendimento dentro dos filtros). */
export function agentConversions(quotes: readonly AgentQuoteRow[], candidates: readonly AgentSessionRow[]): AgentConversion[] {
    const result: AgentConversion[] = []
    for (const quote of quotes) {
        if (!isAgentQuote(quote) || !acceptedWithinValidity(quote)) continue
        const session = attributeQuote(quote, candidates)
        if (session) result.push({ quoteId: quote.id, total: quote.total ?? 0, aceitaEm: new Date(quote.aceitaEm!), session })
    }
    return result
}

export const inWindow = (date: Date, inicio: Date | null, fim: Date) => (!inicio || date.getTime() >= inicio.getTime()) && date.getTime() <= fim.getTime()

export interface AgentTotals {
    atendimentos: number
    passagens: number
    comCotacao: number
    convertidos: number
    valorConvertido: number
    taxaCotacao: number | null
    taxaConversao: number | null
    duracaoMediaMin: number | null
    comJogadaAceita: number
}

export function agentTotals(sessions: readonly AgentSessionRow[], conversions: readonly AgentConversion[]): AgentTotals {
    const passagens = sessions.filter((session) => session.status === "passado")
    const comCotacao = sessions.filter((session) => session.quoteId).length
    const ended = sessions.filter((session) => session.encerradoEm)
    const duration = ended.reduce((sum, session) => sum + (new Date(session.encerradoEm!).getTime() - new Date(session.iniciadoEm).getTime()), 0)
    return {
        atendimentos: sessions.length,
        passagens: passagens.length,
        comCotacao,
        convertidos: conversions.length,
        valorConvertido: conversions.reduce((sum, conversion) => sum + conversion.total, 0),
        taxaCotacao: pct(comCotacao, sessions.length),
        taxaConversao: pct(conversions.length, sessions.length),
        duracaoMediaMin: ended.length ? Math.round(duration / ended.length / 60_000) : null,
        comJogadaAceita: sessions.filter((session) => session.jogadas.some((play) => play.situacao === "aceita")).length,
    }
}

/**
 * Funil Atendimentos → Com cotação do agente → Convertidos. A passagem ao vendedor NÃO é etapa: o
 * agente converte sozinho ou passa, então ela fica ao lado do funil (KPI Passagens + Destino). A %
 * é sobre a etapa anterior (limitada a 100%: a conversão entra pela data do aceite, não pela do
 * atendimento).
 */
export function agentFunnel(totals: AgentTotals): AgentFunnelStep[] {
    const steps: Array<Omit<AgentFunnelStep, "pctAnterior">> = [
        { id: "atendimentos", label: "Atendimentos", valor: totals.atendimentos },
        { id: "cotacao", label: "Com cotação do agente", valor: totals.comCotacao },
        { id: "convertidos", label: "Convertidos", valor: totals.convertidos },
    ]
    return steps.map((step, index) => {
        if (index === 0) return { ...step, pctAnterior: null }
        const previous = steps[index - 1]!.valor
        const value = pct(step.valor, previous)
        return { ...step, pctAnterior: value === null ? null : Math.min(100, value) }
    })
}

const dayKey = (date: Date) => new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 10)

/** Pontos por dia (até 31 dias) ou por semana (a partir do início do período). */
export function agentEvolution(sessions: readonly AgentSessionRow[], conversions: readonly AgentConversion[], inicio: Date | null, fim: Date): { granularidade: "dia" | "semana"; pontos: AgentEvolutionPoint[] } {
    const firstSession = sessions.reduce<number | null>((min, session) => {
        const time = new Date(session.iniciadoEm).getTime()
        return min === null || time < min ? time : min
    }, null)
    const start = startOfDayBr(inicio ?? new Date(firstSession ?? fim.getTime()))
    const days = Math.max(1, Math.ceil((fim.getTime() - start.getTime() + 1) / DAY_MS))
    const granularidade = days <= DAILY_MAX_DAYS ? "dia" : "semana"
    const size = granularidade === "dia" ? DAY_MS : 7 * DAY_MS
    const count = Math.max(1, Math.ceil(days / (size / DAY_MS)))
    const pontos: AgentEvolutionPoint[] = Array.from({ length: count }, (_, index) => ({ inicio: dayKey(new Date(start.getTime() + index * size)), atendimentos: 0, passagens: 0, conversoes: 0 }))
    const bucket = (date: Date | null) => {
        if (!date) return null
        const index = Math.floor((new Date(date).getTime() - start.getTime()) / size)
        return index >= 0 && index < count ? pontos[index]! : null
    }
    for (const session of sessions) {
        const point = bucket(session.iniciadoEm)
        if (point) point.atendimentos += 1
        if (session.status === "passado") {
            const handoff = bucket(session.encerradoEm ?? session.iniciadoEm)
            if (handoff) handoff.passagens += 1
        }
    }
    for (const conversion of conversions) {
        const point = bucket(conversion.aceitaEm)
        if (point) point.conversoes += 1
    }
    return { granularidade, pontos }
}

function groupStats(sessions: readonly AgentSessionRow[], conversions: readonly AgentConversion[]): AgentGroupStats {
    const totals = agentTotals(sessions, conversions)
    return { atendimentos: totals.atendimentos, taxaCotacao: totals.taxaCotacao, taxaConversao: totals.taxaConversao, taxaJogadasAceitas: pct(totals.comJogadaAceita, totals.atendimentos) }
}

const bySession = (conversions: readonly AgentConversion[], predicate: (session: AgentSessionRow) => boolean) => conversions.filter((conversion) => predicate(conversion.session))

export interface BuildInput {
    sessions: AgentSessionRow[]
    conversions: AgentConversion[]
    previous: { sessions: AgentSessionRow[]; conversions: AgentConversion[] } | null
    inicio: Date | null
    fim: Date
    branchName: (filialId: string | null) => string
}

export function buildSalesAgentDashboard(input: BuildInput): Omit<SalesAgentDashboardDto, "robo"> {
    const { sessions, conversions, previous } = input
    const totals = agentTotals(sessions, conversions)
    const before = previous ? agentTotals(previous.sessions, previous.conversions) : null
    // Taxa sem atendimento (ou duração sem atendimento encerrado) é "sem dado", nunca zero.
    const kpi = (value: number | null, old: number | null | undefined) => (value === null ? null : indicator(value, before ? (old ?? null) : null))

    const motivos = new Map<HandoffReason, number>()
    for (const session of sessions) if (session.status === "passado" && session.motivo) motivos.set(session.motivo, (motivos.get(session.motivo) ?? 0) + 1)
    const totalMotivos = [...motivos.values()].reduce((sum, value) => sum + value, 0)
    const destinos = (["vendedor", "bolsao"] as const).map((destino) => ({ destino, total: sessions.filter((session) => session.destino === destino).length }))
    const totalDestinos = destinos.reduce((sum, item) => sum + item.total, 0)

    const controle = sessions.filter((session) => session.grupo === "controle")
    const comJogadas = sessions.filter((session) => session.grupo === "jogadas")

    const branchIds = [...new Set(sessions.map((session) => session.filialId))]
    const filiais: AgentBranchRow[] = branchIds
        .map((filialId) => {
            const rows = sessions.filter((session) => session.filialId === filialId)
            const branchTotals = agentTotals(rows, bySession(conversions, (session) => session.filialId === filialId))
            return { filialId, nome: input.branchName(filialId), atendimentos: branchTotals.atendimentos, passagens: branchTotals.passagens, taxaCotacao: branchTotals.taxaCotacao, taxaConversao: branchTotals.taxaConversao, valorConvertido: branchTotals.valorConvertido }
        })
        .sort((a, b) => b.atendimentos - a.atendimentos || a.nome.localeCompare(b.nome, "pt-BR"))

    return {
        comparacao: previous !== null,
        totais: {
            atendimentos: kpi(totals.atendimentos, before?.atendimentos),
            passagens: kpi(totals.passagens, before?.passagens),
            taxaCotacao: kpi(totals.taxaCotacao, before?.taxaCotacao),
            taxaConversao: kpi(totals.taxaConversao, before?.taxaConversao),
            duracaoMediaMin: kpi(totals.duracaoMediaMin, before?.duracaoMediaMin),
            valorConvertido: kpi(totals.valorConvertido, before?.valorConvertido),
        },
        funil: { etapas: agentFunnel(totals) },
        evolucao: agentEvolution(sessions, conversions, input.inicio, input.fim),
        motivos: [...motivos.entries()]
            .map(([motivo, total]) => ({ motivo, label: HANDOFF_REASON_LABELS[motivo] ?? motivo, total, pct: pct(total, totalMotivos) ?? 0 }))
            .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "pt-BR")),
        destinos: totalDestinos ? destinos.map((item) => ({ ...item, pct: pct(item.total, totalDestinos) ?? 0 })) : [],
        segmentos: SEGMENTS.map((segmento) => {
            const rows = sessions.filter((session) => session.segmento === segmento)
            const stats = agentTotals(rows, bySession(conversions, (session) => session.segmento === segmento))
            return { segmento, atendimentos: stats.atendimentos, taxaCotacao: stats.taxaCotacao, taxaConversao: stats.taxaConversao }
        }),
        jogadas: PLAYS.map((jogada) => {
            const records = sessions.flatMap((session) => session.jogadas.filter((play) => play.jogada === jogada))
            const oferecidas = records.filter((play) => play.situacao === "aceita" || play.situacao === "recusada").length
            const aceitas = records.filter((play) => play.situacao === "aceita").length
            return { jogada, label: PLAY_LABELS[jogada], oferecidas, aceitas, taxaAceite: pct(aceitas, oferecidas) }
        }),
        grupos: controle.length
            ? {
                  jogadas: groupStats(comJogadas, bySession(conversions, (session) => session.grupo === "jogadas")),
                  controle: groupStats(controle, bySession(conversions, (session) => session.grupo === "controle")),
              }
            : null,
        filiais,
    }
}

/** Resumo do agente numa campanha (bloco da aba "Por campanha" e colunas da aba "Campanhas"). */
export function agentCampaignSummary(sessions: readonly AgentSessionRow[], conversions: readonly AgentConversion[]): AgentCampaignSummary {
    const totals = agentTotals(sessions, conversions)
    return { atendimentos: totals.atendimentos, passagens: totals.passagens, cotacoes: totals.comCotacao, convertidos: totals.convertidos, taxaConversao: totals.taxaConversao, valorConvertido: totals.valorConvertido }
}
