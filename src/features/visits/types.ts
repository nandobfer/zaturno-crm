import type { TemplateButtonDto } from "@/features/settings/types"
import type { VariableSource } from "@/features/whatsapp/template-mapping/utils/variables"
import type { VisitCycle, VisitFieldType, VisitOrigin, VisitReasonDef, VisitResult, VisitStatus, VisitView } from "./constants"
import type { VisitReminderSourceType } from "./utils/visit-reminder"
import type { NextStepSuggestion } from "./utils/next-step"
import type { VisitFormField } from "./utils/visit-form"

/** DTOs de Visitas e check-in (issue #51). */

export interface VisitReminderTemplateDto {
    templateId: string
    name: string
    language: string
    header: { format: "TEXT"; text: string } | null
    body: { text: string }
    buttons: TemplateButtonDto[]
    variaveis: Record<string, VariableSource<VisitReminderSourceType>>
}

export interface VisitSettingsDto {
    ativo: boolean
    raioMetros: number
    /** Visita "Não realizada" aceita check-in atrasado (senão, só reagendando). */
    checkinAtrasado: boolean
    ciclo: VisitCycle
    motivosSemVenda: VisitReasonDef[]
    formulario: VisitFormField[]
    lembreteTemplate: VisitReminderTemplateDto | null
    /** Número de WhatsApp que envia o lembrete (ZC-37). */
    whatsappNumberId: string | null
    /** Problema do número de envio (desativado, removido, sem número) para o aviso da tela. */
    avisoNumero?: string | null
}

/** O que as telas de quem visita precisam (sem o template): `GET /visits/config`. */
export type VisitConfigDto = Omit<VisitSettingsDto, "lembreteTemplate" | "whatsappNumberId" | "avisoNumero">

export interface VisitPhotoDto {
    key: string
    url: string | null
}

export interface VisitAnswerDto {
    campoId: string
    nome: string
    tipo: VisitFieldType
    valor: unknown
}

export interface VisitDto {
    id: string
    clientId: string
    clientNome: string
    vendedorId: string
    vendedorNome: string | null
    appointmentId: string | null
    origem: VisitOrigin
    status: VisitStatus
    data: string
    planejadaInicio: string | null
    planejadaFim: string | null
    checkin: {
        em: string
        offline: boolean
        localizacao: { latitude: number; longitude: number; precisao: number | null } | null
        fotos: VisitPhotoDto[]
        distanciaMetros: number | null
        raioMetros: number | null
        foraDoRaio: boolean
        justificativa: string | null
        justificativaPendente: boolean
        definiuLocalizacaoCliente: boolean
    } | null
    checkout: {
        em: string
        offline: boolean
        resultado: VisitResult
        motivo: { id: string; nome: string; texto: string | null } | null
        proposal: { id: string; numero: string } | null
        respostas: VisitAnswerDto[]
        fotos: VisitPhotoDto[]
        duracaoMin: number
        aposFechamento: boolean
    } | null
    fechadaAutomaticamenteEm: string | null
}

export interface VisitListResponse {
    items: VisitDto[]
    total: number
    nextOffset: number | null
    visao: VisitView
    podeVerEquipe: boolean
}

export interface CheckoutResponse {
    visit: VisitDto
    /** Sugestão do próximo passo (o vendedor confirma, ajusta ou descarta); `null` em Venda. */
    proximoPasso: NextStepSuggestion | null
}

/** Visita em andamento de quem está logado (destaque do Meu dia). */
export interface CurrentVisitResponse {
    visit: VisitDto | null
}

export interface VisitProposalOptionDto {
    id: string
    numero: string
    criadaEm: string
}

/** Ciclo de visita de um cliente na carteira, no Meu dia e na ficha; `null` com Visitas desligado. */
export interface ClientVisitCycleDto {
    vencida: boolean
    nunca: boolean
    vencidaHaDias: number | null
}

/** Localização do cliente (ficha e raio no aparelho). */
export interface ClientLocationDto {
    latitude: number
    longitude: number
    origem: "checkin" | "manual"
    atualizadoEm: string
}

/** Visitas na ficha do cliente: ligado, localização conhecida e ciclo (`GET /clients/{id}/location`). */
export interface ClientVisitSummaryDto {
    visitasAtivo: boolean
    localizacao: ClientLocationDto | null
    ciclo: ClientVisitCycleDto | null
}
