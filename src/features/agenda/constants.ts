import type { ColorToken } from "@/lib/constants/color-palette"

/**
 * Tarefas e Agenda do vendedor (issue #89). Módulo PURO (sem Mongoose): compartilhado por modelos,
 * API e telas.
 */

/** Visões das telas Tarefas e Agenda: as próprias ou as da equipe (só com `agenda.team`). */
export const AGENDA_VIEWS = ["minha", "equipe"] as const
export type AgendaView = (typeof AGENDA_VIEWS)[number]
export const AGENDA_VIEW_LABELS: Record<AgendaView, string> = { minha: "Minha", equipe: "Da equipe" }

/** Tipos fixos de compromisso (não editáveis). "Visita" só com Visitas ligado na empresa (#51). */
export const FIXED_APPOINTMENT_TYPES = ["reuniao", "ligacao", "visita"] as const
export type FixedAppointmentType = (typeof FIXED_APPOINTMENT_TYPES)[number]

export interface FixedAppointmentTypeDef {
    nome: string
    cor: ColorToken
    /** Ainda não pode ser usado (marcado "Em desenvolvimento"). */
    emDesenvolvimento: boolean
    dependencia?: string
}

export const FIXED_APPOINTMENT_TYPE_DEFS: Record<FixedAppointmentType, FixedAppointmentTypeDef> = {
    reuniao: { nome: "Reunião", cor: "azul", emDesenvolvimento: false },
    ligacao: { nome: "Ligação", cor: "verde", emDesenvolvimento: false },
    visita: { nome: "Visita", cor: "laranja", emDesenvolvimento: false, dependencia: "Visitas ligado em Configurações › Carteira" },
}

export const isFixedAppointmentType = (value: string): value is FixedAppointmentType => (FIXED_APPOINTMENT_TYPES as readonly string[]).includes(value)

/** Status gravados do compromisso. */
export const APPOINTMENT_STATUSES = ["agendado", "cancelado"] as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

/** Grade da Agenda: das 6h às 22h, encaixe de 15 minutos. */
export const AGENDA_START_HOUR = 6
export const AGENDA_END_HOUR = 22
export const AGENDA_SLOT_MINUTES = 15

/** Eventos de tempo real (canais da empresa e da filial do cliente + do responsável). */
export const APPOINTMENTS_EVENT = "appointments-changed"
export const APPOINTMENT_TYPES_EVENT = "appointment-types-updated"

/** Chave de unicidade do nome (sem acento, caixa e espaços repetidos). */
export function appointmentTypeKey(nome: string): string {
    return nome
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
}

/** Nomes reservados pelos tipos fixos. */
export const FIXED_APPOINTMENT_TYPE_KEYS = new Set(FIXED_APPOINTMENT_TYPES.map((tipo) => appointmentTypeKey(FIXED_APPOINTMENT_TYPE_DEFS[tipo].nome)))
