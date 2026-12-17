import { formatGoalValue, type GoalValueType } from "@/features/goal-types/constants"
import { brasiliaDay } from "@/features/offers/constants"
import type { DeepPartial } from "react-hook-form"
import type { CampaignStatus } from "../constants"
import { ALLOCATION_MODE_LABEL, CAMPAIGN_OFFER_MODE_LABEL, RESERVATION_HOURS_DEFAULT, RESERVATION_NOT_APPLICABLE } from "../constants"
import type { CampaignChangeInput, CampaignInput } from "../schemas"
import type { CampaignEditMode } from "./lifecycle"
import { formatDay } from "./period-format"
import type { WizardIssue } from "./wizard-issues"

/**
 * Alteração de campanha em andamento (#293), puro: campos liberados, travas do assistente, o que mudou
 * ("antes → depois") e as pendências que valem para enviar a alteração.
 */

/** Grupos de campos da alteração, na ordem do "O que mudou". */
export const CHANGE_KEYS = ["nome", "objetivo", "regras", "metas", "oferta", "periodo.fim", "agenda.janela", "agenda.porMinuto", "alocacao.modo", "alocacao.reservaHoras"] as const
export type ChangeKey = (typeof CHANGE_KEYS)[number]

export const CHANGE_LABEL: Record<ChangeKey, string> = {
    nome: "Nome",
    objetivo: "Objetivo",
    regras: "Regras da campanha",
    metas: "Metas",
    oferta: "Oferta",
    "periodo.fim": "Data fim",
    "agenda.janela": "Janela diária",
    "agenda.porMinuto": "Velocidade",
    "alocacao.modo": "Responsáveis pelas respostas",
    "alocacao.reservaHoras": "Tempo de reserva da conversa",
}

/** Janela e velocidade só mudam enquanto há envios (Em envio e Pausada); na Ativa os envios já terminaram. */
export const scheduleLocked = (status: CampaignStatus) => status === "ativa"

/** Caminhos do formulário liberados numa alteração (o prefixo vale para os filhos, ex.: `alocacao.vendedores`). */
const FREE_FIELDS = ["nome", "objetivo", "regras", "metas", "oferta", "offerId", "periodo.fim", "alocacao"] as const
const SCHEDULE_FIELDS = ["agenda.janela", "agenda.porMinuto"] as const

/**
 * Trava de cada campo no assistente: nada no modo completo, tudo em leitura e, na alteração, só os
 * campos liberados (segmento, template e os inícios ficam travados).
 */
export function fieldLocker(mode: CampaignEditMode, status: CampaignStatus | null | undefined): (field: string) => boolean {
    if (mode === "completo") return () => false
    if (mode === "leitura") return () => true
    const free: readonly string[] = status && scheduleLocked(status) ? FREE_FIELDS : [...FREE_FIELDS, ...SCHEDULE_FIELDS]
    return (field) => !free.some((path) => field === path || field.startsWith(`${path}.`))
}

/**
 * Modo do assistente na tela (#293): a alteração de campanha em andamento e a edição em Aguardando
 * aprovação só começam pelo "Editar" (`editing`); sem permissão de editar, tudo fica em leitura. Detalhe
 * antigo sem `modoEdicao` cai em `podeEditar`.
 */
export function wizardEditMode(
    campaign: { modoEdicao?: CampaignEditMode; podeEditar: boolean; status: CampaignStatus } | null,
    editing: boolean,
    can: (key: "campaigns.edit" | "campaigns.submit") => boolean,
): CampaignEditMode {
    if (!can("campaigns.edit")) return "leitura"
    if (!campaign) return "completo"
    const mode = campaign.modoEdicao ?? (campaign.podeEditar ? "completo" : "leitura")
    if (mode === "alteracao") return editing && can("campaigns.submit") ? "alteracao" : "leitura"
    if (mode === "completo" && campaign.status === "aguardando_aprovacao") return editing ? "completo" : "leitura"
    return mode
}

/** Valores do formulário (o `useWatch` devolve tudo opcional). */
export type CampaignFormValues = DeepPartial<CampaignInput>

const present = <T,>(items: ReadonlyArray<T | undefined> | undefined): T[] => (items ?? []).filter((item): item is T => item !== undefined)

/** Campos da alteração tirados dos valores do formulário (o mesmo formato do `campaignChangeSchema`). */
export function changeOf(values: CampaignFormValues): CampaignChangeInput {
    return {
        nome: values.nome ?? "",
        objetivo: values.objetivo ?? "",
        regras: values.regras ?? "",
        metas: present(values.metas).map((meta) => ({ goalTypeId: meta.goalTypeId ?? "", valor: Number(meta.valor ?? 0) })),
        oferta: { modo: values.oferta?.modo ?? "nenhuma", productIds: present(values.oferta?.productIds) },
        offerId: values.offerId ?? null,
        periodo: { fim: values.periodo?.fim ?? "" },
        agenda: { janela: { de: values.agenda?.janela?.de ?? "", ate: values.agenda?.janela?.ate ?? "" }, porMinuto: Number(values.agenda?.porMinuto ?? 0) },
        alocacao: { modo: values.alocacao?.modo ?? "filial", vendedores: present(values.alocacao?.vendedores), reservaHoras: values.alocacao?.reservaHoras ?? RESERVATION_HOURS_DEFAULT },
    }
}

/** A campanha como vai ficar: a versão aprovada com a alteração por cima. */
export function applyChange(input: CampaignInput, change: CampaignChangeInput): CampaignInput {
    return {
        ...input,
        nome: change.nome,
        objetivo: change.objetivo,
        regras: change.regras,
        metas: change.metas,
        oferta: change.oferta,
        offerId: change.oferta?.modo === "oferta" ? change.offerId : null,
        periodo: { inicio: input.periodo?.inicio ?? null, fim: change.periodo.fim },
        agenda: { ...input.agenda, janela: change.agenda.janela, porMinuto: change.agenda.porMinuto },
        alocacao: { modo: change.alocacao.modo, vendedores: change.alocacao.vendedores ?? [], reservaHoras: change.alocacao.reservaHoras },
    }
}

/** Valor comparável de cada grupo (o que não vale no modo escolhido não conta como mudança). */
function comparable(change: CampaignChangeInput, key: ChangeKey): unknown {
    switch (key) {
        case "nome":
            return change.nome.trim()
        case "objetivo":
            return change.objetivo?.trim() ?? ""
        case "regras":
            return change.regras?.trim() ?? ""
        case "metas":
            return (change.metas ?? []).map((meta) => [meta.goalTypeId, Number(meta.valor)])
        case "oferta": {
            const modo = change.oferta?.modo ?? "nenhuma"
            return [modo, modo === "oferta" ? change.offerId : null, modo === "produtos" ? [...(change.oferta?.productIds ?? [])].sort() : []]
        }
        case "periodo.fim":
            return change.periodo.fim
        case "agenda.janela":
            return [change.agenda.janela.de, change.agenda.janela.ate]
        case "agenda.porMinuto":
            return Number(change.agenda.porMinuto)
        case "alocacao.modo":
            return [change.alocacao.modo, change.alocacao.modo === "manual" ? [...(change.alocacao.vendedores ?? [])].sort() : []]
        case "alocacao.reservaHoras":
            // Agente Atendente (ZC-90): a reserva não se aplica, o tempo guardado não conta.
            return change.alocacao.modo === "agente" ? null : Number(change.alocacao.reservaHoras ?? RESERVATION_HOURS_DEFAULT)
    }
}

/** Grupos que mudaram, na ordem do "O que mudou". */
export function changedKeys(before: CampaignChangeInput, after: CampaignChangeInput): ChangeKey[] {
    return CHANGE_KEYS.filter((key) => JSON.stringify(comparable(before, key)) !== JSON.stringify(comparable(after, key)))
}

/** Nomes para o "O que mudou" (oferta, produtos, vendedores e tipos de meta), resolvidos no servidor. */
export interface ChangeNames {
    offers: ReadonlyMap<string, string>
    products: ReadonlyMap<string, string>
    users: ReadonlyMap<string, string>
    goals: ReadonlyMap<string, { nome: string; tipoValor: GoalValueType }>
}

export interface ChangeLine {
    campo: string
    antes: string
    depois: string
}

const EMPTY = "(vazio)"
const TEXT_MAX = 120

const text = (value: string | null | undefined) => {
    const trimmed = (value ?? "").trim()
    if (!trimmed) return EMPTY
    return trimmed.length > TEXT_MAX ? `${trimmed.slice(0, TEXT_MAX - 1)}…` : trimmed
}

const list = (items: string[]) => (items.length ? items.join(", ") : EMPTY)

function display(change: CampaignChangeInput, key: ChangeKey, names: ChangeNames): string {
    switch (key) {
        case "nome":
            return text(change.nome)
        case "objetivo":
            return text(change.objetivo)
        case "regras":
            return text(change.regras)
        case "metas":
            return list(
                (change.metas ?? []).map((meta) => {
                    const goal = names.goals.get(meta.goalTypeId)
                    return goal ? `${goal.nome} ${formatGoalValue(Number(meta.valor), goal.tipoValor)}` : `Meta ${Number(meta.valor)}`
                }),
            )
        case "oferta": {
            const modo = change.oferta?.modo ?? "nenhuma"
            if (modo === "oferta") return change.offerId ? (names.offers.get(change.offerId) ?? "Oferta") : EMPTY
            if (modo === "produtos") return `${CAMPAIGN_OFFER_MODE_LABEL.produtos}: ${list((change.oferta?.productIds ?? []).map((id) => names.products.get(id) ?? "Produto"))}`
            return CAMPAIGN_OFFER_MODE_LABEL.nenhuma
        }
        case "periodo.fim":
            return change.periodo.fim ? formatDay(change.periodo.fim) : EMPTY
        case "agenda.janela":
            return `${change.agenda.janela.de} – ${change.agenda.janela.ate}`
        case "agenda.porMinuto":
            return `${Number(change.agenda.porMinuto)} mensagens por minuto`
        case "alocacao.modo":
            if (change.alocacao.modo === "manual") return `${ALLOCATION_MODE_LABEL.manual}: ${list((change.alocacao.vendedores ?? []).map((id) => names.users.get(id) ?? "Usuário"))}`
            return ALLOCATION_MODE_LABEL[change.alocacao.modo]
        case "alocacao.reservaHoras":
            if (change.alocacao.modo === "agente") return RESERVATION_NOT_APPLICABLE
            return `${Number(change.alocacao.reservaHoras ?? RESERVATION_HOURS_DEFAULT)} h`
    }
}

/** "O que mudou": uma linha por grupo alterado, antes → depois. */
export function changeLines(before: CampaignChangeInput, after: CampaignChangeInput, names: ChangeNames): ChangeLine[] {
    return changedKeys(before, after).map((key) => ({ campo: CHANGE_LABEL[key], antes: display(before, key, names), depois: display(after, key, names) }))
}

export const PERIOD_END_PAST_MESSAGE = "A data fim não pode ser anterior a hoje."

/** A data fim da alteração: obrigatória, a partir de hoje (Brasília) e não antes do início do período. */
export function periodEndIssue(fim: string | null | undefined, inicio: string | null | undefined, today: string = brasiliaDay(new Date())): string | null {
    if (!fim) return "Defina a data fim do período."
    if (fim < today) return PERIOD_END_PAST_MESSAGE
    if (inicio && fim < inicio) return "A data fim deve ser igual ou posterior à data início."
    return null
}

/**
 * Pendências que valem para enviar a alteração: só as dos campos liberados. As regras do início (período
 * e envios a partir de hoje) não valem mais, porque a campanha já começou; a data fim vale a partir de hoje.
 */
export function changeIssues(issues: readonly WizardIssue[], values: CampaignFormValues, status: CampaignStatus, today: string = brasiliaDay(new Date())): WizardIssue[] {
    const locked = fieldLocker("alteracao", status)
    const kept = issues.filter((issue) => issue.field !== "periodo" && issue.field !== "agenda.inicio" && !locked(issue.field))
    const end = periodEndIssue(values.periodo?.fim, values.periodo?.inicio, today)
    return end ? [...kept, { step: "agenda", field: "periodo", message: end, line: null }] : kept
}
