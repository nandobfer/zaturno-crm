/**
 * Importância do cliente (issue #87): Alta, Média, Baixa ou Sem compra, pelo faturamento dos últimos 12
 * meses comparado com todos os clientes da empresa (curva de Pareto). Calculada todo dia e ao mudar os
 * cortes; gravada no cliente (`clients.importancia`).
 */

export const IMPORTANCE_LEVELS = ["alta", "media", "baixa", "sem_compra"] as const
export type ImportanceLevel = (typeof IMPORTANCE_LEVELS)[number]

export const IMPORTANCE_LABELS: Record<ImportanceLevel, string> = { alta: "Alta", media: "Média", baixa: "Baixa", sem_compra: "Sem compra" }

/** Posição na ordem Prioridade da Minha carteira (Alta → Sem compra). */
export const IMPORTANCE_RANK: Record<ImportanceLevel, number> = { alta: 1, media: 2, baixa: 3, sem_compra: 4 }

export const IMPORTANCE_HINT = "Calculada pelo faturamento dos últimos 12 meses."

/** Padrão dos cortes (percentual acumulado do faturamento da empresa) e da tarefa atrasada no topo. */
export const IMPORTANCE_DEFAULTS = { corteAlta: 80, corteMedia: 95, atrasadasPrimeiro: true } as const

/** Janela do faturamento, em meses. */
export const IMPORTANCE_WINDOW_MONTHS = 12

/** Tempo real: a importância dos clientes da empresa foi recalculada (payload vazio). */
export const CLIENTS_IMPORTANCE_EVENT = "clients-importance-updated"
