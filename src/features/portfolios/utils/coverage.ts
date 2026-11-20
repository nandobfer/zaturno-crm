import type { CoverageSituation } from "../constants"

/**
 * Cobertura temporária (issue #88): datas em dias de Brasília (`yyyy-MM-dd`, inclusivos). O dono não
 * muda; durante o período o provisório vê e atende os clientes do titular. Funções puras.
 */

export interface CoveragePeriod {
    inicio: string
    fim: string
    encerradaEm?: Date | string | null
}

export function coverageSituation(coverage: CoveragePeriod, today: string): CoverageSituation {
    if (coverage.encerradaEm || coverage.fim < today) return "encerrada"
    return coverage.inicio > today ? "agendada" : "ativa"
}

/** Os períodos se cruzam (dias inclusivos)? */
export function periodsOverlap(a: { inicio: string; fim: string }, b: { inicio: string; fim: string }): boolean {
    return a.inicio <= b.fim && b.inicio <= a.fim
}

/** Filtro Mongo: coberturas ativas no dia. */
export function activeCoverageFilter(today: string): Record<string, unknown> {
    return { encerradaEm: null, inicio: { $lte: today }, fim: { $gte: today } }
}

/** Filtro Mongo: coberturas que ainda não acabaram (ativas e agendadas). */
export function openCoverageFilter(today: string): Record<string, unknown> {
    return { encerradaEm: null, fim: { $gte: today } }
}

/** "Provisório: {nome} até dd/mm". */
export function coverageBadgeLabel(provisorioNome: string, fim: string): string {
    const [, mes, dia] = fim.split("-")
    return `Provisório: ${provisorioNome} até ${dia}/${mes}`
}

/** "dd/mm/aaaa" de um dia `yyyy-MM-dd`. */
export function formatDay(day: string): string {
    const [ano, mes, dia] = day.split("-")
    return `${dia}/${mes}/${ano}`
}
