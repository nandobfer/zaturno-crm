import type { AgendaView } from "@/features/agenda/constants"
import type { TaskHistoryType, TaskStatus } from "./constants"

export interface TaskHistoryDto {
    tipo: TaskHistoryType
    em: string
    porNome: string
    deNome: string | null
    paraNome: string | null
    prazoAnterior: string | null
    prazoNovo: string | null
    motivo: string | null
}

export interface TaskDto {
    id: string
    titulo: string
    clientId: string
    clientNome: string
    leadId: string | null
    /** `YYYY-MM-DD` (Brasília). */
    prazo: string
    /** Efetivo: aberta com prazo vencido vem "atrasada". */
    status: TaskStatus
    responsavelId: string
    responsavelNome: string | null
    motivoCancelamento: string | null
    concluidaEm: string | null
    criadaEm: string
    historico: TaskHistoryDto[]
}

export interface TaskListResponse {
    items: TaskDto[]
    total: number
    nextOffset: number | null
    visao: AgendaView
    podeVerEquipe: boolean
}
