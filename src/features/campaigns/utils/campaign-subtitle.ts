import { brasiliaDay } from "@/features/offers/constants"
import type { CampaignStatus } from "../constants"

export const NEW_CAMPAIGN_SUBTITLE = "Monte a campanha em 5 etapas e envie para aprovação."
export const DRAFT_SUBTITLE = "Revise as etapas, salve o rascunho e submeta para aprovação."

/** Dados da campanha usados no subtítulo (detalhe da campanha; reaproveitável no Dashboard). */
export interface CampaignSubtitleInput {
    status: CampaignStatus
    agendaInicio: string | null
    periodo: { inicio: string | null; fim: string | null }
    disparo: { iniciadoEm: string | null; concluidoEm: string | null }
    historico: ReadonlyArray<{ acao: string; em: string }>
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Dia (`yyyy-MM-dd`) em Brasília de um ISO ou de um dia já pronto. */
const dayOf = (value: string | null | undefined): string | null => {
    if (!value) return null
    if (DAY.test(value)) return value
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : brasiliaDay(date)
}

const fullDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`

/** "Texto dd/mm/aaaa." ou, sem a data, o texto sem ela. */
const withDay = (text: string, day: string | null, fallback: string) => (day ? `${text} ${fullDay(day)}.` : fallback)

const latest = (...days: Array<string | null>) => days.filter((day): day is string => Boolean(day)).sort().at(-1) ?? null

/**
 * Subtítulo abaixo do nome da campanha, conforme o status exibido: a data é a do momento em que a
 * campanha entrou no status (Agendada: o início marcado do disparo). Encerrada: a mais tardia entre a
 * data fim do período e a conclusão dos envios (é quando ela passou a aparecer encerrada).
 */
export function campaignSubtitle(campaign: CampaignSubtitleInput | null): string {
    if (!campaign) return NEW_CAMPAIGN_SUBTITLE
    const { disparo } = campaign
    switch (campaign.status) {
        case "rascunho":
            return DRAFT_SUBTITLE
        case "aguardando_aprovacao": {
            const submitted = [...campaign.historico].filter((item) => item.acao === "submeter").sort((a, b) => a.em.localeCompare(b.em)).at(-1)
            return withDay("Enviada para aprovação em", dayOf(submitted?.em), "Enviada para aprovação.")
        }
        case "agendada":
            return withDay("Disparo agendado para", dayOf(campaign.agendaInicio), "Disparo agendado.")
        case "em_disparo":
        case "ativa":
            return withDay("Disparo iniciado em", dayOf(disparo.iniciadoEm), "Disparo iniciado.")
        case "pausada":
            return "Disparo pausado."
        case "concluida":
            return withDay("Campanha encerrada em", latest(dayOf(campaign.periodo.fim), dayOf(disparo.concluidoEm)), "Campanha encerrada.")
        case "abortada":
            return withDay("Campanha abortada em", dayOf(disparo.concluidoEm), "Campanha abortada.")
    }
}
