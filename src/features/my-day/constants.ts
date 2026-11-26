/**
 * Meu dia e resumo matinal (issue #90): motivos de "Quem atender hoje", limites e os padrões do resumo.
 */

/** Motivos, na ordem de prioridade (o primeiro pesa mais na ordem da lista). */
export const WHO_TO_SERVE_REASONS = ["tarefa_atrasada", "visita_vencida", "em_risco", "volta_ao_bolsao", "momento_recompra", "indicado_classificador"] as const
export type WhoToServeReasonType = (typeof WHO_TO_SERVE_REASONS)[number]

/** Clientes mostrados no bloco (o total completo aparece com o link para a Minha carteira). */
export const WHO_TO_SERVE_LIMIT = 20
/** Candidatos lidos por motivo (Em risco, Bolsão, recompra), já em ordem de importância e compra mais antiga; a união é ordenada em memória. */
export const WHO_TO_SERVE_SCAN_LIMIT = 500

/** Itens por bloco no texto do WhatsApp ("e mais {n}"). */
export const SUMMARY_TEXT_ITEMS = 5

/** Até quanto tempo depois do horário o resumo ainda é enviado (o agendador pode ter ficado fora do ar). */
export const SUMMARY_CATCH_UP_MINUTES = 120

export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const
export const WEEKDAY_SHORT: Record<number, string> = { 0: "Dom", 1: "Seg", 2: "Ter", 3: "Qua", 4: "Qui", 5: "Sex", 6: "Sáb" }
export const WEEKDAY_LONG: Record<number, string> = { 0: "domingo", 1: "segunda", 2: "terça", 3: "quarta", 4: "quinta", 5: "sexta", 6: "sábado" }

export const MORNING_SUMMARY_DEFAULTS = { ativo: true, horario: "07:00", dias: [1, 2, 3, 4, 5] as number[] } as const

/** Por que um vendedor não recebeu o resumo do dia (`morning_summary_sends.motivo`). */
export const SUMMARY_SKIP_REASONS = ["preferencia_desligada", "sem_celular", "nada_para_hoje", "sem_template"] as const
export type SummarySkipReason = (typeof SUMMARY_SKIP_REASONS)[number]
