import type { ConversationSourceType } from "@/features/whatsapp/template-mapping/catalogs"
import { CONVERSATION_CATALOG } from "@/features/whatsapp/template-mapping/catalogs"
import {
    TEXT_SOURCE,
    isSourceComplete,
    mediaHeaderFormat,
    renderMapped,
    sourceFieldLabel,
    templateFields,
    type TemplateShape,
    type VariableSource,
} from "@/features/whatsapp/template-mapping/utils/variables"
import type { TemplateFieldsInput } from "../schemas"

/**
 * Template da Nova conversa pelo mapa de variáveis da campanha (GO-DEV-709): um destinatário só,
 * já conhecido — cada origem vira o valor real. O resultado vai no `startConversationSchema`.
 */

export type ConversationSource = VariableSource<ConversationSourceType>

export interface ConversationRecipient {
    cliente: { razaoSocial: string; nomeFantasia: string | null; cidade: string; uf: string }
    contato: { nome: string }
    responsavel: { vendedor: string | null; filial: string | null }
    atendente: { nome: string }
    empresa: { nome: string }
}

export interface ConversationTemplateDraft {
    templateId: string
    templateName: string
    language: string
    variaveis: Record<string, ConversationSource>
    midiaCabecalho: { storageKey: string; fileName: string; mimeType: string; fileSize: number } | null
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? ""

/** Valor da origem para este destinatário ("" quando o cadastro não tem o dado). */
export function resolveConversationSource(source: ConversationSource, recipient: ConversationRecipient): string {
    const campo = source.campo ?? ""
    const raw = (() => {
        switch (source.tipo) {
            case TEXT_SOURCE:
                return source.valor ?? ""
            case "cliente":
                return recipient.cliente[campo as keyof ConversationRecipient["cliente"]] ?? ""
            case "contato":
                return campo === "primeiroNome" ? firstName(recipient.contato.nome) : recipient.contato.nome
            case "responsavel":
                return recipient.responsavel[campo as keyof ConversationRecipient["responsavel"]] ?? ""
            case "atendente":
                return campo === "primeiroNome" ? firstName(recipient.atendente.nome) : recipient.atendente.nome
            case "empresa":
                return recipient.empresa.nome
        }
    })()
    return raw.trim()
}

/** Pendências (pt-BR) do mapa; vazio = pronto para enviar. */
export function conversationMappingIssues(template: TemplateShape, draft: ConversationTemplateDraft, recipient: ConversationRecipient): string[] {
    const issues: string[] = []
    for (const field of templateFields(template)) {
        const source = draft.variaveis[field.key]
        if (!source) issues.push(`${field.label}: escolha a origem`)
        else if (!isSourceComplete(CONVERSATION_CATALOG, source)) issues.push(`${field.label}: complete a origem`)
        else if (!resolveConversationSource(source, recipient)) issues.push(`${field.label}: o dado está vazio no cadastro`)
    }
    if (mediaHeaderFormat(template) && !draft.midiaCabecalho) issues.push("Envie o arquivo do cabeçalho")
    return issues
}

/** Corpo do `POST contacts/{id}/conversation` com os valores já resolvidos. */
export function toStartConversationInput(template: TemplateShape, draft: ConversationTemplateDraft, recipient: ConversationRecipient): TemplateFieldsInput {
    const parametros: Record<string, string> = {}
    const parametrosCabecalho: Record<string, string> = {}
    const parametrosBotoes: NonNullable<TemplateFieldsInput["parametrosBotoes"]> = []
    for (const field of templateFields(template)) {
        const source = draft.variaveis[field.key]
        if (!source) continue
        const value = resolveConversationSource(source, recipient)
        if (field.kind === "body") parametros[String(field.number)] = value
        else if (field.kind === "header") parametrosCabecalho[String(field.number)] = value
        else parametrosBotoes.push({ index: field.index, subType: field.subType, value })
    }
    return {
        templateId: draft.templateId,
        templateName: draft.templateName,
        language: draft.language,
        parametros,
        ...(Object.keys(parametrosCabecalho).length > 0 ? { parametrosCabecalho } : {}),
        ...(parametrosBotoes.length > 0 ? { parametrosBotoes } : {}),
        ...(draft.midiaCabecalho ? { midiaCabecalho: draft.midiaCabecalho } : {}),
    }
}

/** Texto da prévia com os valores reais (sem valor, o rótulo da origem entre colchetes). */
export function renderConversationText(text: string, kind: "header" | "body", draft: ConversationTemplateDraft, recipient: ConversationRecipient): string {
    return renderMapped(text, kind, draft.variaveis, (source) => resolveConversationSource(source, recipient), (source) => sourceFieldLabel(CONVERSATION_CATALOG, source))
}
