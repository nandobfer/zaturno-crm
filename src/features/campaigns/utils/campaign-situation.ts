import { brasiliaDay, type OfferSituation } from "@/features/offers/constants"
import { PENDING_CHANGE_FILTER, type CampaignOfferMode, type CampaignStatus, type CampaignStatusFilter } from "../constants"
import { formatDay } from "./period-format"

/**
 * Situação exibida da campanha. Os envios terminarem (`concluida` gravado) não encerram mais a campanha:
 * até a data fim do período ela aparece como `ativa` (clientes respondem, vendedores negociam, metas são
 * apuradas); passada a data fim, como `concluida` ("Encerrada"). Sem período (campanha antiga), encerrada.
 * Nada é regravado no banco: a situação é calculada na leitura (sem agendador).
 */
export function campaignSituation(status: CampaignStatus, periodoFim: string | null | undefined, today: string = brasiliaDay(new Date())): CampaignStatus {
    if (status !== "concluida") return status
    return periodoFim && periodoFim >= today ? "ativa" : "concluida"
}

/** Filtro Mongo de "encerrada": abortada ou envios concluídos com a data fim já passada (ou sem período). */
export function closedCampaignFilter(today: string = brasiliaDay(new Date())): Record<string, unknown> {
    return {
        $or: [{ status: "abortada" }, { status: "concluida", $or: [{ "periodo.fim": null }, { "periodo.fim": { $lt: today } }] }],
    }
}

/**
 * Filtro Mongo da lista por situação exibida (`ativa` e `concluida` dependem da data fim) e, no #293, as
 * campanhas em andamento (Em envio, Pausada, Ativa) com alteração aguardando aprovação.
 */
export function situationFilter(statuses: readonly CampaignStatusFilter[], today: string = brasiliaDay(new Date())): Record<string, unknown> {
    const stored = statuses.filter((status): status is CampaignStatus => status !== "ativa" && status !== "concluida" && status !== PENDING_CHANGE_FILTER)
    const or: Record<string, unknown>[] = []
    if (stored.length) or.push({ status: { $in: stored } })
    if (statuses.includes("ativa")) or.push({ status: "concluida", "periodo.fim": { $gte: today } })
    if (statuses.includes("concluida")) or.push({ status: "concluida", $or: [{ "periodo.fim": null }, { "periodo.fim": { $lt: today } }] })
    if (statuses.includes(PENDING_CHANGE_FILTER)) {
        or.push({ alteracaoPendente: { $ne: null }, $or: [{ status: { $in: ["em_disparo", "pausada"] } }, { status: "concluida", "periodo.fim": { $gte: today } }] })
    }
    return { $or: or }
}

/** Hoje (`yyyy-MM-dd`) em Brasília. */
export const todayInBrasilia = (now: Date = new Date()) => brasiliaDay(now)

export interface PeriodCheckInput {
    periodo: { inicio: string | null; fim: string | null } | null | undefined
    /** Início dos envios (agenda). */
    agendaInicio: Date | string | null | undefined
    /** Término previsto dos envios. */
    terminoPrevisto?: Date | string | null
}

/** Pendências do período que impedem submeter (mensagens pt-BR). */
export function periodIssues({ periodo, agendaInicio }: PeriodCheckInput, today: string = todayInBrasilia()): string[] {
    const issues: string[] = []
    if (!periodo?.inicio || !periodo.fim) return ["Defina o período da campanha (data início e data fim)."]
    if (periodo.inicio < today) issues.push("A data início do período não pode ser anterior a hoje.")
    if (periodo.fim < periodo.inicio) issues.push("A data fim deve ser igual ou posterior à data início.")
    if (agendaInicio) {
        const start = brasiliaDay(agendaInicio)
        if (start < periodo.inicio || start > periodo.fim) issues.push("O início dos envios precisa estar dentro do período da campanha.")
    }
    return issues
}

export interface DispatchVigencyInput {
    periodo: { fim: string | null } | null
    ofertaModo: CampaignOfferMode
    /** Oferta da campanha (modo `oferta`); `null` = não encontrada. */
    oferta: { situacao: OfferSituation } | null
}

const EXPIRED_WAY_OUT = "Conclua os envios ou aborte a campanha."

/**
 * Iniciar agora e retomar começam envios: com o período encerrado (data fim antes de hoje) ou, no modo
 * oferta, com a oferta fora de vigência (encerrada, inativa ou excluída), ficam bloqueados (#133).
 * Mesma regra na tela e no servidor.
 */
export function dispatchExpiredReason({ periodo, ofertaModo, oferta }: DispatchVigencyInput, today: string = todayInBrasilia()): string | null {
    if (periodo?.fim && periodo.fim < today) return `O período da campanha terminou em ${formatDay(periodo.fim)}. ${EXPIRED_WAY_OUT}`
    if (ofertaModo === "oferta" && oferta?.situacao !== "vigente" && oferta?.situacao !== "agendada") return `A oferta da campanha não está mais vigente. ${EXPIRED_WAY_OUT}`
    return null
}

/** A previsão de término dos envios ultrapassa a data fim da campanha (aviso, não bloqueia). */
export function dispatchEndsAfterPeriod(periodoFim: string | null | undefined, terminoPrevisto: Date | string | null | undefined): boolean {
    if (!periodoFim || !terminoPrevisto) return false
    return brasiliaDay(terminoPrevisto) > periodoFim
}
