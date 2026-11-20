import type { ICampaignGoal } from "@/lib/db/models/Campaign"
import type { CampaignGoalProgressDto } from "../types"
import { expectedPace, goalStatus, type GoalTiming } from "./goal-status"

/** Base das metas calculadas: uma linha por cliente do público congelado. */
export interface GoalRow {
    contatado: boolean
    convertido: boolean
    convertidoEm: Date | null
    valor: number
}

/** A conversão conta na meta até a data fim do período. */
export const convertedInGoalPeriod = (row: Pick<GoalRow, "convertidoEm">, periodoFim: Date | null) =>
    !periodoFim || !row.convertidoEm || row.convertidoEm.getTime() <= periodoFim.getTime()

export interface GoalActuals {
    financeira: number
    conversao: number | null
    acionamento: number | null
}

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : null)

/**
 * Realizado das metas padrão:
 * - financeira: valor convertido (cotações aceitas) dos clientes da campanha até a data fim do período;
 * - conversão: clientes convertidos ÷ clientes acionados (mensagem entregue), em %;
 * - acionamento: clientes acionados ÷ clientes do público, em %.
 */
export function goalActuals(rows: readonly GoalRow[], periodoFim: Date | null): GoalActuals {
    const inPeriod = (row: GoalRow) => convertedInGoalPeriod(row, periodoFim)
    const acionados = rows.filter((row) => row.contatado)
    const convertidos = rows.filter((row) => row.convertido && inPeriod(row))
    return {
        financeira: Math.round(convertidos.reduce((sum, row) => sum + row.valor, 0) * 100) / 100,
        conversao: pct(convertidos.filter((row) => row.contatado).length, acionados.length),
        acionamento: pct(acionados.length, rows.length),
    }
}

/** Meta × realizado com ritmo esperado e status (`timing` ausente = sem ritmo nem status de ritmo). */
export function goalProgress(metas: readonly ICampaignGoal[], actuals: GoalActuals | null, timing: GoalTiming | null = null, names: ReadonlyMap<string, string> = new Map()): CampaignGoalProgressDto[] {
    return metas.map((meta) => {
        const manual = !meta.metrica
        const realizado = manual ? (meta.realizado ?? null) : actuals ? actuals[meta.metrica!] : null
        const progresso = realizado === null || meta.valor <= 0 ? null : realizado / meta.valor
        const ritmoEsperado = timing && !manual ? expectedPace(meta.metrica ?? null, meta.valor, timing) : null
        return {
            goalTypeId: String(meta.goalTypeId),
            nome: meta.nome,
            tipoValor: meta.tipoValor,
            metrica: meta.metrica ?? null,
            valor: meta.valor,
            realizado,
            progresso,
            atingida: progresso !== null && progresso >= 1,
            manual,
            realizadoEm: manual && meta.realizadoEm ? new Date(meta.realizadoEm).toISOString() : null,
            realizadoPorNome: manual && meta.realizadoPor ? (names.get(String(meta.realizadoPor)) ?? null) : null,
            ritmoEsperado,
            status: goalStatus({ manual, valor: meta.valor, realizado, ritmoEsperado }, timing?.phase ?? null),
        }
    })
}

/** Quem informou o realizado das metas personalizadas (para buscar os nomes). */
export const goalAuthors = (metas: readonly ICampaignGoal[]): string[] => metas.flatMap((meta) => (meta.realizadoPor ? [String(meta.realizadoPor)] : []))
