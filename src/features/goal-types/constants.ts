/** Tipos de meta das campanhas (sem Mongoose): compartilhado por modelo, API e telas. */

export const GOAL_VALUE_TYPES = ["percentual", "moeda", "numero"] as const
export type GoalValueType = (typeof GOAL_VALUE_TYPES)[number]

export const GOAL_VALUE_TYPE_LABEL: Record<GoalValueType, string> = {
    percentual: "Percentual (%)",
    moeda: "Moeda (R$)",
    numero: "Número",
}

/** Métricas com realizado calculado pelo CRM (as metas padrão). */
export const GOAL_METRICS = ["financeira", "conversao", "acionamento"] as const
export type GoalMetric = (typeof GOAL_METRICS)[number]

export const DEFAULT_GOAL_TYPES: ReadonlyArray<{ nome: string; tipoValor: GoalValueType; metrica: GoalMetric; descricao: string }> = [
    { nome: "Meta financeira", tipoValor: "moeda", metrica: "financeira", descricao: "Valor convertido em vendas pelos clientes da campanha." },
    { nome: "Meta de conversão", tipoValor: "percentual", metrica: "conversao", descricao: "Clientes acionados que converteram." },
    { nome: "Meta de acionamento", tipoValor: "percentual", metrica: "acionamento", descricao: "Clientes do público que receberam a mensagem." },
]

export const GOAL_METRIC_DESCRIPTION: Record<GoalMetric, string> = Object.fromEntries(DEFAULT_GOAL_TYPES.map((item) => [item.metrica, item.descricao])) as Record<GoalMetric, string>

/** Evento de tempo real (canais da empresa e das filiais) quando os tipos de meta mudam. */
export const GOAL_TYPES_EVENT = "goal-types-updated"

/** Chave de unicidade do nome (sem acento, caixa e espaços repetidos). */
export function goalTypeKey(nome: string): string {
    return nome
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
}

/** Valor formatado conforme o tipo (R$ 150.000,00 · 20% · 1.500). */
export function formatGoalValue(value: number, tipo: GoalValueType): string {
    if (tipo === "moeda") return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    if (tipo === "percentual") return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
    return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
}
