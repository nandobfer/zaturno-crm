import type { WizardStepStatus } from "@/components/wizard/WizardStepper"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import { campaignInputSchema, type CampaignInput } from "../schemas"
import { brasiliaDay } from "@/features/offers/constants"
import { periodIssues } from "./campaign-situation"
import { toStartDate } from "./start-date"
import { templateMappingIssues } from "./template-variables"

/**
 * Pendências do assistente de campanha (puro), calculadas a partir dos VALORES: uma fonte só para o
 * stepper (contagem por etapa), a marcação dos campos em cada etapa e as linhas "Antes de submeter".
 */

export type IssueStepId = "segmento" | "oferta" | "whatsapp" | "agenda"

export interface WizardIssue {
    step: IssueStepId
    /** Caminho do campo (ex.: `nome`, `template`, `agenda.inicio`), usado para marcar e focar. */
    field: string
    /** Mensagem exibida junto do campo. */
    message: string
    /** Linha da lista "Antes de submeter"; `null` quando a lista já tem uma linha própria para isso. */
    line: string | null
}

export const ISSUE_STEP_LABEL: Record<IssueStepId, string> = { segmento: "Segmento", oferta: "Oferta", whatsapp: "WhatsApp", agenda: "Agenda" }

const ROOT_STEP: Record<string, IssueStepId> = {
    nome: "segmento",
    objetivo: "segmento",
    regras: "segmento",
    metas: "segmento",
    segmento: "segmento",
    oferta: "oferta",
    offerId: "oferta",
    template: "whatsapp",
    whatsappNumberId: "whatsapp",
    periodo: "agenda",
    agenda: "agenda",
    alocacao: "agenda",
}

/** Texto da linha "Antes de submeter" de cada campo raiz (sem a etapa). */
const ROOT_LINE: Record<string, string> = {
    nome: "Informe o nome da campanha",
    objetivo: "Revise o objetivo da campanha",
    regras: "Revise as regras da campanha",
    metas: "Revise as metas da campanha",
    segmento: "Revise o segmento da campanha",
    oferta: "Revise a oferta da campanha",
    offerId: "Revise a oferta da campanha",
    template: "Revise o template",
    agenda: "Revise a janela e a velocidade de envio",
    alocacao: "Escolha ao menos um vendedor para o rateio manual",
}

/** Linha própria de um campo quando o texto da raiz não serve (ex.: o tempo de reserva, issue #245). */
const FIELD_LINE: Record<string, string> = {
    "alocacao.reservaHoras": "Informe o tempo de reserva da conversa entre 1 e 72 horas",
}

export const issueLine = (text: string, step: IssueStepId) => `${text} (etapa ${ISSUE_STEP_LABEL[step]})`

/** Pendências da etapa Oferta: no modo escolhido, a oferta ou ao menos um produto ("Sem oferta" não pede nada). */
export function offerPending(values: Partial<Pick<CampaignInput, "oferta" | "offerId">> | undefined): string[] {
    const modo = values?.oferta?.modo ?? "oferta"
    if (modo === "oferta" && !values?.offerId) return ["Oferta"]
    if (modo === "produtos" && !(values?.oferta?.productIds ?? []).length) return ["Produtos"]
    return []
}

/** Pendências do template: escolher, continuar aprovado no número e mapear todas as variáveis. */
export function templatePending(value: CampaignInput["template"] | null, templates?: readonly WhatsAppTemplateDto[]): string[] {
    if (!value) return ["Template"]
    if (!templates) return []
    const template = templates.find((item) => item.templateId === value.templateId)
    if (!template) return ["Template indisponível"]
    return templateMappingIssues(template, value).length ? ["Variáveis do template"] : []
}

const TEMPLATE_ISSUE: Record<string, { message: string; line: string }> = {
    Template: { message: "Escolha o template da mensagem.", line: "Escolha o template" },
    "Template indisponível": { message: "O template escolhido não está mais aprovado no número de envio. Escolha outro.", line: "Escolha outro template: o atual não está mais aprovado" },
    "Variáveis do template": { message: "Defina a origem de todas as variáveis do template.", line: "Defina a origem de todas as variáveis do template" },
}

/** Todas as pendências da campanha, na ordem das etapas. */
export function campaignIssues(values: unknown, templates?: readonly WhatsAppTemplateDto[], today: string = brasiliaDay(new Date())): WizardIssue[] {
    const input = (values ?? {}) as Partial<CampaignInput>
    const issues: WizardIssue[] = []
    const seenRoots = new Set<string>()
    const templateKeys = templatePending(input.template ?? null, templates)

    const parsed = campaignInputSchema.safeParse(values)
    if (!parsed.success) {
        for (const issue of parsed.error.issues) {
            const root = String(issue.path[0] ?? "")
            const step = ROOT_STEP[root]
            // Período: as mensagens próprias (abaixo) cobrem o que o schema aponta.
            if (!step || root === "periodo") continue
            const field = issue.path.map(String).join(".")
            // Template com pendência própria (abaixo): só a linha mais específica entra na lista.
            const own = FIELD_LINE[field]
            const first = !seenRoots.has(root) && !(root === "template" && templateKeys.length > 0)
            if (!own) seenRoots.add(root)
            const text = own ?? (first ? ROOT_LINE[root] : undefined)
            issues.push({ step, field, message: issue.message, line: text ? issueLine(text, step) : null })
        }
    }

    const offer = offerPending(input)
    if (offer.includes("Oferta")) issues.push({ step: "oferta", field: "offerId", message: "Escolha uma oferta ativa, produtos avulsos ou siga sem oferta.", line: null })
    if (offer.includes("Produtos")) issues.push({ step: "oferta", field: "oferta.productIds", message: "Escolha ao menos um produto avulso ou siga sem oferta.", line: null })

    // Número de envio (ZC-37): sem ele não há templates, limite de 24 h nem envio.
    if (!input.whatsappNumberId) issues.push({ step: "whatsapp", field: "whatsappNumberId", message: "Escolha o número de envio.", line: issueLine("Escolha o número de envio", "whatsapp") })

    for (const key of templateKeys) {
        const known = TEMPLATE_ISSUE[key]!
        issues.push({ step: "whatsapp", field: "template", message: known.message, line: issueLine(known.line, "whatsapp") })
    }

    const start = toStartDate(input.agenda?.inicio)
    for (const message of periodIssues({ periodo: input.periodo, agendaInicio: start }, today)) {
        issues.push({ step: "agenda", field: message.startsWith("O início dos envios") ? "agenda.inicio" : "periodo", message, line: null })
    }
    if (!start) issues.push({ step: "agenda", field: "agenda.inicio", message: "Escolha a data de início dos envios.", line: null })

    const order: IssueStepId[] = ["segmento", "oferta", "whatsapp", "agenda"]
    return issues.sort((a, b) => order.indexOf(a.step) - order.indexOf(b.step))
}

/** Mensagem da pendência de um campo (o próprio caminho ou um filho dele). */
export function issueFor(issues: readonly WizardIssue[], field: string): string | undefined {
    return issues.find((issue) => issue.field === field || issue.field.startsWith(`${field}.`))?.message
}

export type StepStatus = WizardStepStatus

export interface StepStatusInput {
    steps: ReadonlyArray<{ id: string }>
    current: number
    /** Etapas já abertas e etapas de onde a pessoa já saiu. */
    opened: ReadonlySet<string>
    left: ReadonlySet<string>
    /** Quantidade de pendências por etapa (mesma ordem de `steps`). */
    counts: readonly number[]
    /** Etapas sem estado próprio (ex.: Confirmar). */
    neutral?: readonly string[]
}

/**
 * Um único estado por etapa: Concluída (aberta e sem pendência), Com pendência (a pessoa já saiu dela
 * e falta algo) ou Não visitada (número). A atual, na primeira visita, fica neutra até sair.
 */
export function stepStatuses({ steps, current, opened, left, counts, neutral = [] }: StepStatusInput): StepStatus[] {
    return steps.map((step, index) => {
        if (neutral.includes(step.id)) return "todo"
        const isOpened = opened.has(step.id) || index === current
        if (!isOpened) return "todo"
        if ((counts[index] ?? 0) === 0) return "done"
        return left.has(step.id) ? "pending" : "todo"
    })
}
