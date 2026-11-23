import { DEFAULT_STAGE_KEYS, type LeadStage } from "@/features/funnel/constants"
import { NOT_CONTACTED_REASONS, reasonSource, type NotContactedReason } from "@/features/campaigns/utils/recipient-contact"
import type { CampaignReportData, RankingEntryDto } from "../types"
import { NONE } from "./campaign-report-filters"

/**
 * Agregação do relatório por campanha sobre as linhas por cliente (já no escopo e nos filtros).
 * Recorte de dias: contatados, entrega, respostas, convertidos, valor e volumes contam só o que
 * aconteceu no período; público, motivos de não contato e etapas mostram a situação atual.
 */

export interface ReportRow {
    vendedorId: string | null
    contatado: boolean
    contatoEm: Date | null
    motivo: NotContactedReason | null
    enviadoEm: Date | null
    lida: boolean
    respondeuEm: Date | null
    leadId: string | null
    etapa: LeadStage | null
    convertido: boolean
    convertidoEm: Date | null
    valor: number
    volumes: Record<string, number>
}

export interface DayRange {
    inicio: Date
    fim: Date
}

const OFFSET_MS = 3 * 3_600_000
const DAY_MS = 86_400_000
const MAX_DAYS = 92

/** Dia (Brasília) de uma data, como `YYYY-MM-DD`. */
export const dayKeyBr = (date: Date) => new Date(date.getTime() - OFFSET_MS).toISOString().slice(0, 10)
export const startOfDayKey = (day: string) => new Date(`${day}T00:00:00.000-03:00`)
export const endOfDayKey = (day: string) => new Date(`${day}T23:59:59.999-03:00`)

/** Recorte pedido (`de`/`ate`, dias) limitado à vigência do disparo; `null` = toda a campanha. */
export function clampPeriod(input: { de?: string; ate?: string }, vigencia: { de: string; ate: string }): { de: string; ate: string } | null {
    if (!input.de && !input.ate) return null
    const de = [input.de ?? vigencia.de, vigencia.de].sort().at(-1)!
    const ate = [input.ate ?? input.de ?? vigencia.ate, vigencia.ate].sort()[0]!
    if (de > ate) return { de: vigencia.ate < de ? vigencia.ate : de, ate: vigencia.ate < de ? vigencia.ate : de }
    return { de, ate }
}

const within = (range: DayRange | null) => (date: Date | null) => (!range ? true : Boolean(date && date >= range.inicio && date <= range.fim))

function sumVolumes(rows: readonly ReportRow[], target: Record<string, number> = {}) {
    for (const row of rows) for (const [id, value] of Object.entries(row.volumes)) target[id] = (target[id] ?? 0) + value
    return target
}

export function aggregateReport(
    rows: readonly ReportRow[],
    {
        periodo,
        vigencia,
        sellers,
        prazoHoras,
        etapas: stages = DEFAULT_STAGE_KEYS,
    }: {
        periodo: DayRange | null
        vigencia: { de: string; ate: string }
        sellers: Map<string, string>
        prazoHoras: number
        /** Chaves das colunas do quadro da empresa, na ordem do funil (ZC-29). */
        etapas?: readonly LeadStage[]
    },
): CampaignReportData {
    const inPeriod = within(periodo)
    const contatados = rows.filter((row) => row.contatado && inPeriod(row.contatoEm))
    const convertidos = rows.filter((row) => row.convertido && inPeriod(row.convertidoEm))
    const naoContatados = rows.filter((row) => !row.contatado)

    const motivos = NOT_CONTACTED_REASONS.map((motivo) => ({ motivo, total: naoContatados.filter((row) => row.motivo === motivo).length, origem: reasonSource(motivo, prazoHoras) }))
        // "Aguardando entrega" e "Outros" só aparecem quando há clientes.
        .filter((item) => item.total > 0 || (item.motivo !== "aguardando_entrega" && item.motivo !== "outros"))

    const bySeller = new Map<string, number>()
    for (const row of rows) if (row.leadId) bySeller.set(row.vendedorId ?? NONE, (bySeller.get(row.vendedorId ?? NONE) ?? 0) + 1)
    const responsaveis = [...bySeller.entries()]
        .map(([id, total]) => ({ id, nome: id === NONE ? "Sem responsável" : (sellers.get(id) ?? "Vendedor sem acesso"), total }))
        .sort((a, b) => (a.id === NONE ? 1 : b.id === NONE ? -1 : b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR")))

    return {
        kpis: {
            clientes: rows.length,
            contatados: contatados.length,
            naoContatados: naoContatados.length,
            convertidos: convertidos.length,
            valor: convertidos.reduce((sum, row) => sum + row.valor, 0),
            volumes: sumVolumes(convertidos),
        },
        conversao: { comContato: convertidos.filter((row) => row.contatado).length, semContato: convertidos.filter((row) => !row.contatado).length },
        etapas: stages.map((etapa) => ({ etapa, total: rows.filter((row) => row.etapa === etapa).length })),
        responsaveis,
        motivos,
        entrega: {
            publico: rows.length,
            enviadas: rows.filter((row) => row.enviadoEm && inPeriod(row.enviadoEm)).length,
            entregues: contatados.length,
            lidas: contatados.filter((row) => row.lida).length,
            responderam: rows.filter((row) => row.respondeuEm && inPeriod(row.respondeuEm)).length,
        },
        diario: dailySeries(rows, vigencia, periodo),
    }
}

function dailySeries(rows: readonly ReportRow[], vigencia: { de: string; ate: string }, periodo: DayRange | null): CampaignReportData["diario"] {
    const contacts = new Map<string, number>()
    const replies = new Map<string, number>()
    for (const row of rows) {
        if (row.contatado && row.contatoEm) contacts.set(dayKeyBr(row.contatoEm), (contacts.get(dayKeyBr(row.contatoEm)) ?? 0) + 1)
        if (row.respondeuEm) replies.set(dayKeyBr(row.respondeuEm), (replies.get(dayKeyBr(row.respondeuEm)) ?? 0) + 1)
    }
    const days: string[] = []
    for (let time = startOfDayKey(vigencia.de).getTime(); time <= startOfDayKey(vigencia.ate).getTime(); time += DAY_MS) days.push(dayKeyBr(new Date(time)))
    let acumulado = [...contacts.entries()].filter(([day]) => day < (days.at(-MAX_DAYS) ?? vigencia.de)).reduce((sum, [, total]) => sum + total, 0)
    return days.slice(-MAX_DAYS).map((dia) => {
        acumulado += contacts.get(dia) ?? 0
        return {
            dia,
            contatados: contacts.get(dia) ?? 0,
            respostas: replies.get(dia) ?? 0,
            acumulado,
            noPeriodo: !periodo || (startOfDayKey(dia) <= periodo.fim && endOfDayKey(dia) >= periodo.inicio),
        }
    })
}

/**
 * Ranking de vendedores: vendas convertidas (no período) por responsável do lead, com volume e
 * valor. Só nome e resultado — exceção controlada à carteira. Inclui "você" mesmo sem venda
 * quando você tem oportunidades na visão.
 */
export function buildRanking(rows: readonly ReportRow[], { periodo, sellers, meId }: { periodo: DayRange | null; sellers: Map<string, string>; meId: string }): RankingEntryDto[] {
    const inPeriod = within(periodo)
    const entries = new Map<string, RankingEntryDto>()
    for (const row of rows) {
        if (!row.vendedorId || !row.leadId) continue
        const entry = entries.get(row.vendedorId) ?? { vendedorId: row.vendedorId, nome: sellers.get(row.vendedorId) ?? "Vendedor sem acesso", vendas: 0, valor: 0, volumes: {}, oportunidades: 0, voce: row.vendedorId === meId }
        entry.oportunidades += 1
        if (row.convertido && inPeriod(row.convertidoEm)) {
            entry.vendas += 1
            entry.valor += row.valor
            sumVolumes([row], entry.volumes)
        }
        entries.set(row.vendedorId, entry)
    }
    return [...entries.values()].filter((entry) => entry.vendas > 0 || entry.voce)
}

export type RankingOrder = "vendas" | "valor" | `volume:${string}`

export function sortRanking(entries: readonly RankingEntryDto[], order: RankingOrder): RankingEntryDto[] {
    const metric = (entry: RankingEntryDto) => (order === "vendas" ? entry.vendas : order === "valor" ? entry.valor : (entry.volumes[order.slice("volume:".length)] ?? 0))
    return [...entries].sort((a, b) => metric(b) - metric(a) || b.vendas - a.vendas || b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR"))
}
