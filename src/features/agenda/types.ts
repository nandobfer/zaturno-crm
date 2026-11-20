import type { VisitStatus } from "@/features/visits/constants"
import type { ColorToken } from "@/lib/constants/color-palette"
import type { AgendaView, AppointmentStatus } from "./constants"

/** Tipo de compromisso para escolha e exibição: fixo (`reuniao`, `ligacao`, `visita`) ou da empresa (id). */
export interface AppointmentTypeDto {
    id: string
    nome: string
    cor: ColorToken
    ativo: boolean
    fixo: boolean
    /** "Em desenvolvimento" (Visita, até Visitas e check-in). */
    emDesenvolvimento: boolean
    dependencia: string | null
}

export interface AppointmentHistoryDto {
    tipo: "criado" | "repassado" | "reagendado" | "editado" | "cancelado"
    em: string
    porNome: string
    deNome: string | null
    paraNome: string | null
    antes: string | null
    depois: string | null
    motivo: string | null
}

export interface AppointmentDto {
    id: string
    tipo: string
    tipoNome: string
    cor: ColorToken
    clientId: string
    clientNome: string
    leadId: string | null
    data: string
    inicio: string
    fim: string
    inicioEm: string
    fimEm: string
    observacoes: string
    responsavelId: string
    responsavelNome: string | null
    status: AppointmentStatus
    motivoCancelamento: string | null
    historico: AppointmentHistoryDto[]
    /** Visita ligada ao compromisso do tipo Visita (issue #51); `null` nos demais tipos ou sem visita. */
    visita: AppointmentVisitDto | null
}

export interface AppointmentVisitDto {
    id: string
    status: VisitStatus
}

export interface AppointmentListResponse {
    items: AppointmentDto[]
    visao: AgendaView
    podeVerEquipe: boolean
}

/** "Próximo passo" do cliente na Minha carteira: próximo compromisso e as tarefas abertas. */
export interface ClientNextStepDto {
    compromisso: { tipoNome: string; cor: import("@/lib/constants/color-palette").ColorToken; data: string; inicio: string } | null
    /** Abertas, incluindo as atrasadas. */
    tarefasAbertas: number
    tarefaAtrasada: boolean
}
