import type { ImportanceLevel } from "@/features/client-importance/constants"

/**
 * Visitas e check-in (issue #51). Módulo PURO (sem Mongoose): compartilhado por modelo, API, rotina e
 * telas. Visitas é opcional por empresa (Configurações › Carteira › Visitas, desligado de fábrica).
 */

/** Status gravados. `cancelada` vem do compromisso cancelado e não aparece nas listas. */
export const VISIT_STATUSES = ["planejada", "em_andamento", "realizada", "nao_realizada", "sem_checkout", "cancelada"] as const
export type VisitStatus = (typeof VISIT_STATUSES)[number]
/** Status que aparecem no filtro da tela Visitas. */
export const VISIBLE_VISIT_STATUSES = ["planejada", "em_andamento", "realizada", "nao_realizada", "sem_checkout"] as const satisfies readonly VisitStatus[]
export type VisibleVisitStatus = (typeof VISIBLE_VISIT_STATUSES)[number]

export const VISIT_STATUS_LABELS: Record<VisitStatus, string> = {
    planejada: "Planejada",
    em_andamento: "Em andamento",
    realizada: "Realizada",
    nao_realizada: "Não realizada",
    sem_checkout: "Sem check-out",
    cancelada: "Cancelada",
}

export const VISIT_RESULTS = ["proposta", "venda", "sem_venda", "ausente"] as const
export type VisitResult = (typeof VISIT_RESULTS)[number]
export const VISIT_RESULT_LABELS: Record<VisitResult, string> = { proposta: "Proposta", venda: "Venda", sem_venda: "Sem venda", ausente: "Cliente ausente" }

export const VISIT_ORIGINS = ["agenda", "na_hora"] as const
export type VisitOrigin = (typeof VISIT_ORIGINS)[number]

/** Visões da tela Visitas: as próprias ou as da equipe (só com `visits.team`). */
export const VISIT_VIEWS = ["minha", "equipe"] as const
export type VisitView = (typeof VISIT_VIEWS)[number]

/** Tipos de campo do formulário da visita. */
export const VISIT_FIELD_TYPES = ["texto", "texto_longo", "numero", "escolha", "multipla", "sim_nao", "fotos"] as const
export type VisitFieldType = (typeof VISIT_FIELD_TYPES)[number]
export const VISIT_FIELD_TYPE_LABELS: Record<VisitFieldType, string> = {
    texto: "Texto",
    texto_longo: "Texto longo",
    numero: "Número",
    escolha: "Escolha",
    multipla: "Múltipla escolha",
    sim_nao: "Sim/Não",
    fotos: "Fotos",
}
export const VISIT_FIELD_WITH_OPTIONS: readonly VisitFieldType[] = ["escolha", "multipla"]

/** Motivo "Outro" de "Sem venda": pede o texto. */
export const OTHER_REASON_ID = "outro"

export interface VisitReasonDef {
    id: string
    nome: string
}

export const DEFAULT_NO_SALE_REASONS: readonly VisitReasonDef[] = [
    { id: "preco", nome: "Preço" },
    { id: "sem_estoque", nome: "Sem estoque" },
    { id: "comprou_de_outro", nome: "Comprou de outro" },
    { id: "sem_necessidade", nome: "Sem necessidade agora" },
    { id: OTHER_REASON_ID, nome: "Outro" },
]

export type VisitCycle = Record<ImportanceLevel, number>

/** Padrões de Configurações › Carteira › Visitas. */
export const VISIT_DEFAULTS = {
    ativo: false,
    raioMetros: 300,
    /** Visita "Não realizada" aceita o check-in atrasado? Padrão: não, só reagendando o compromisso. */
    checkinAtrasado: false,
    ciclo: { alta: 15, media: 30, baixa: 60, sem_compra: 90 } as VisitCycle,
} as const

export const VISIT_RADIUS_LIMITS = { min: 50, max: 5000 } as const
export const VISIT_CYCLE_LIMITS = { min: 1, max: 365 } as const
export const VISIT_FORM_MAX_FIELDS = 30
export const VISIT_MAX_PHOTOS = 10
export const VISIT_PHOTO_MAX_BYTES = 5 * 1024 * 1024
export const VISIT_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const

/** Lembrete da visita esquecida: aberta há 4 horas. */
export const VISIT_REMINDER_HOURS = 4
/** Check-in com horário do aparelho: até 5 minutos no futuro (relógio adiantado). */
export const VISIT_CLOCK_TOLERANCE_MS = 5 * 60 * 1000
/** Tempo máximo para obter a localização do aparelho. */
export const GEOLOCATION_TIMEOUT_MS = 15_000

/** Eventos de tempo real. */
export const VISITS_EVENT = "visits-changed"
export const VISIT_SETTINGS_EVENT = "visits-settings-updated"
export const VISIT_REMINDER_EVENT = "visit-reminder"

export const VISIT_ALREADY_CLOSED_MESSAGE = "Esta visita já foi registrada."
export const VISIT_MISSED_MESSAGE = "Esta visita não foi feita no dia. Reagende o compromisso para fazer o check-in."
export const VISIT_IN_PROGRESS_MESSAGE = (cliente: string) => `Você tem uma visita em andamento em ${cliente}. Faça o check-out antes.`
export const VISIT_REMINDER_TEXT = (cliente: string) => `Sua visita em ${cliente} ainda está aberta. Faça o check-out.`
export const VISIT_OUT_OF_RADIUS_MESSAGE = (distancia: string) => `Você está a ${distancia} do cliente. Informe o motivo.`
