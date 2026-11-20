import type { SendableTemplateDto } from "@/features/conversations/types"
import { missingFields, type TemplateValues } from "@/features/conversations/utils/template-fill"
import type { ProposalSendInput } from "../schemas"
import type { ProposalRecipientDto } from "../types"

/**
 * Rascunho do envio da proposta (assistente e "Reenviar"): contato, legenda (janela aberta) ou
 * template com cabeçalho de documento (janela fechada) e os valores das variáveis dele.
 */
export interface ProposalSendDraft {
    contactId: string | null
    legenda: string
    templateId: string | null
    values: TemplateValues
}

export const EMPTY_SEND_DRAFT: ProposalSendDraft = { contactId: null, legenda: "", templateId: null, values: { parametros: {} } }

/** Templates que podem levar a proposta: aprovados, suportados e com cabeçalho de documento. */
export const documentTemplates = (templates: readonly SendableTemplateDto[]) => templates.filter((template) => template.suportado && template.header?.format === "DOCUMENT")

export const isWindowOpen = (recipient: ProposalRecipientDto | undefined, now = Date.now()) => Boolean(recipient?.janelaExpiraEm && new Date(recipient.janelaExpiraEm).getTime() > now)

/** O que ainda impede o envio (mensagem pt-BR), ou `null`. */
export function sendDraftProblem(draft: ProposalSendDraft, recipient: ProposalRecipientDto | undefined, template: SendableTemplateDto | undefined): string | null {
    if (!recipient) return "Escolha o contato que vai receber a proposta"
    if (recipient.bloqueio) return `${recipient.nome}: ${recipient.bloqueio.toLowerCase()}`
    if (isWindowOpen(recipient)) return null
    if (!template) return "Janela de 24 h fechada: escolha um modelo de mensagem com documento no cabeçalho"
    const missing = missingFields(template, draft.values)
    return missing.length ? `Preencha ${missing.map((field) => field.label).join(", ")}` : null
}

/** Rascunho válido → corpo de `POST .../proposals/{id}/send`. */
export function toSendInput(draft: ProposalSendDraft, recipient: ProposalRecipientDto, template: SendableTemplateDto | undefined): ProposalSendInput {
    if (isWindowOpen(recipient) || !template) return { contactId: recipient.contactId, ...(draft.legenda.trim() ? { legenda: draft.legenda.trim() } : {}) }
    return {
        contactId: recipient.contactId,
        template: {
            templateId: template.templateId,
            templateName: template.name,
            language: template.language,
            parametros: draft.values.parametros,
            ...(draft.values.parametrosCabecalho ? { parametrosCabecalho: draft.values.parametrosCabecalho } : {}),
            ...(draft.values.parametrosBotoes?.length ? { parametrosBotoes: draft.values.parametrosBotoes } : {}),
        },
    }
}

/** Mensagem padrão junto do PDF (janela aberta; RN-029): "Olá, {nome}! Segue a proposta nº X, válida até DD/MM/AAAA." */
export const defaultCaption = (contactName: string, numero: string | null, validade: string | null) => {
    const first = contactName.trim().split(/\s+/)[0] ?? ""
    return `Olá${first ? `, ${first}` : ""}! Segue a proposta${numero ? ` nº ${numero}` : ""}${validade ? `, válida até ${validade}` : ""}.`
}
