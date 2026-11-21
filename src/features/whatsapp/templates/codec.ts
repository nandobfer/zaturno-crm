import type { TemplateButtonDto, TemplateHeaderDto, TemplateStatusDto, WhatsAppTemplateDto } from "@/features/settings/types"
import type { TemplateFormData } from "@/features/settings/schemas/whatsapp-template.schema"
import { examplesRecord, variableNumbers } from "@/features/settings/utils/template-variables"

/**
 * Conversões puras dos templates (cópia do `TemplateComponentCodec` do orquestrador antigo, só com
 * variáveis numeradas — o formulário do CRM não usa nomeadas):
 * - formulário → `components` da Meta (`POST /{waba}/message_templates` e `POST /{template_id}`);
 * - template da Meta (`GET .../message_templates`) → registro local (cabeçalho, corpo, rodapé, botões);
 * - registro → DTO das telas, com as regras de edição (`canEdit`/`canDelete`/`lockReason`).
 */

type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
type JsonObject = { [key: string]: Json }

/** Status em que a Meta aceita editar o template. */
export const EDITABLE_TEMPLATE_STATUSES: readonly TemplateStatusDto[] = ["APPROVED", "REJECTED", "PAUSED"]

const KNOWN_STATUSES: readonly TemplateStatusDto[] = [
    "PENDING",
    "APPROVED",
    "REJECTED",
    "PAUSED",
    "DISABLED",
    "IN_APPEAL",
    "PENDING_DELETION",
    "DELETED",
    "ARCHIVED",
    "LIMIT_EXCEEDED",
]

export function toTemplateStatus(raw: unknown): TemplateStatusDto {
    const value = String(raw ?? "").toUpperCase()
    return (KNOWN_STATUSES as readonly string[]).includes(value) ? (value as TemplateStatusDto) : "UNKNOWN"
}

export function toTemplateCategory(raw: unknown): WhatsAppTemplateDto["category"] {
    const value = String(raw ?? "").toUpperCase()
    return value === "UTILITY" || value === "AUTHENTICATION" ? value : "MARKETING"
}

export function toQualityScore(raw: unknown): WhatsAppTemplateDto["qualityScore"] {
    const value = String((raw && typeof raw === "object" ? (raw as { score?: unknown }).score : raw) ?? "").toUpperCase()
    return value === "GREEN" || value === "YELLOW" || value === "RED" || value === "UNKNOWN" ? value : null
}

const orderedExamples = (text: string, examples: Record<string, string> | undefined) => variableNumbers(text).map((n) => examples?.[String(n)] ?? "")

/** Formulário → `components` da Meta. */
export function formToMetaComponents(form: TemplateFormData): JsonObject[] {
    if (form.category === "AUTHENTICATION") {
        return [
            { type: "BODY", add_security_recommendation: form.authSecurityRecommendation },
            ...(form.authCodeExpirationMinutes ? [{ type: "FOOTER", code_expiration_minutes: form.authCodeExpirationMinutes }] : []),
            { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE", text: form.authButtonText.trim() }] },
        ]
    }
    const components: JsonObject[] = []
    if (form.headerType === "TEXT") {
        const text = form.headerText.trim()
        const examples = examplesRecord(text, [form.headerExample])
        components.push({ type: "HEADER", format: "TEXT", text, ...(examples ? { example: { header_text: orderedExamples(text, examples) } } : {}) })
    } else if (form.headerType !== "NONE" && form.headerMedia?.mediaHandle) {
        components.push({ type: "HEADER", format: form.headerType, example: { header_handle: [form.headerMedia.mediaHandle] } })
    }
    const body = form.body.trim()
    const bodyExamples = examplesRecord(body, form.bodyExamples)
    components.push({ type: "BODY", text: body, ...(bodyExamples ? { example: { body_text: [orderedExamples(body, bodyExamples)] } } : {}) })
    const footer = form.footer.trim()
    if (footer) components.push({ type: "FOOTER", text: footer })
    if (form.buttons.length > 0) {
        components.push({
            type: "BUTTONS",
            buttons: form.buttons.map((button): JsonObject => {
                switch (button.type) {
                    case "QUICK_REPLY":
                        return { type: "QUICK_REPLY", text: button.text.trim() }
                    case "URL": {
                        const url = button.url.trim()
                        return { type: "URL", text: button.text.trim(), url, ...(/\{\{\s*1\s*\}\}$/.test(url) ? { example: [button.urlExample.trim()] } : {}) }
                    }
                    case "PHONE_NUMBER":
                        return { type: "PHONE_NUMBER", text: button.text.trim(), phone_number: button.phoneNumber.trim() }
                    case "COPY_CODE":
                        return { type: "COPY_CODE", example: button.example.trim() }
                }
            }),
        })
    }
    return components
}

export interface DecodedTemplate {
    header: TemplateHeaderDto | null
    body: { text: string; examples?: Record<string, string> }
    footer: string | null
    buttons: TemplateButtonDto[]
}

const asString = (value: unknown) => (typeof value === "string" ? value : undefined)
const asObject = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {})

function examplesFrom(text: string, list: unknown): Record<string, string> | undefined {
    const values = Array.isArray(list) ? (Array.isArray(list[0]) ? (list[0] as unknown[]) : list) : []
    const numbers = variableNumbers(text)
    if (numbers.length === 0 || values.length === 0) return undefined
    return Object.fromEntries(numbers.map((n, index) => [String(n), String(values[index] ?? "")]))
}

/** `components` da Meta → cabeçalho, corpo, rodapé e botões do CRM. */
export function decodeMetaComponents(components: unknown): DecodedTemplate {
    const decoded: DecodedTemplate = { header: null, body: { text: "" }, footer: null, buttons: [] }
    for (const raw of Array.isArray(components) ? components : []) {
        const component = asObject(raw)
        const type = String(component.type ?? "").toUpperCase()
        const example = asObject(component.example)
        if (type === "HEADER") {
            const format = String(component.format ?? "TEXT").toUpperCase()
            if (format === "IMAGE" || format === "VIDEO" || format === "DOCUMENT") {
                const handle = Array.isArray(example.header_handle) ? asString(example.header_handle[0]) : undefined
                decoded.header = { format, ...(handle && /^https?:\/\//.test(handle) ? { exampleUrl: handle } : {}) }
            } else if (format === "TEXT") {
                const text = asString(component.text) ?? ""
                const examples = examplesFrom(text, example.header_text)
                decoded.header = { format: "TEXT", text, ...(examples ? { examples } : {}) }
            }
        } else if (type === "BODY") {
            const text = asString(component.text) ?? ""
            const examples = examplesFrom(text, example.body_text)
            decoded.body = { text, ...(examples ? { examples } : {}) }
        } else if (type === "FOOTER") {
            decoded.footer = asString(component.text) ?? null
        } else if (type === "BUTTONS") {
            decoded.buttons = (Array.isArray(component.buttons) ? component.buttons : []).map((rawButton): TemplateButtonDto => {
                const button = asObject(rawButton)
                const buttonType = String(button.type ?? "").toUpperCase()
                const text = asString(button.text) ?? ""
                if (buttonType === "URL") {
                    const sample = Array.isArray(button.example) ? asString(button.example[0]) : undefined
                    return { type: "URL", text, url: asString(button.url) ?? "", ...(sample ? { example: sample } : {}) }
                }
                if (buttonType === "PHONE_NUMBER") return { type: "PHONE_NUMBER", text, phoneNumber: asString(button.phone_number) ?? "" }
                if (buttonType === "COPY_CODE") return { type: "COPY_CODE", example: (Array.isArray(button.example) ? asString(button.example[0]) : asString(button.example)) ?? "" }
                if (buttonType === "OTP") return { type: "OTP", text }
                return { type: "QUICK_REPLY", text }
            })
        }
    }
    return decoded
}

export interface TemplateRecordView extends DecodedTemplate {
    templateId: string
    wabaId: string
    name: string
    language: string
    category: WhatsAppTemplateDto["category"]
    status: TemplateStatusDto
    rejectedReason: string | null
    qualityScore: WhatsAppTemplateDto["qualityScore"]
    ownerCompanyId: string | null
    updatedAt: string
}

/** Registro → DTO: sem dono = criado fora do CRM; dono diferente = outra empresa que usa a mesma WABA. */
export function toTemplateDto(record: TemplateRecordView, companyId: string): WhatsAppTemplateDto {
    const ownedByCompany = record.ownerCompanyId !== null && record.ownerCompanyId === companyId
    const statusEditable = EDITABLE_TEMPLATE_STATUSES.includes(record.status)
    const lockReason = !record.ownerCompanyId ? "external" : !ownedByCompany ? "other_company" : !statusEditable ? "status" : null
    return {
        templateId: record.templateId,
        wabaId: record.wabaId,
        isGlobalWaba: false,
        name: record.name,
        language: record.language,
        category: record.category,
        status: record.status,
        rejectedReason: record.rejectedReason,
        qualityScore: record.qualityScore,
        header: record.header,
        body: record.body,
        footer: record.footer,
        buttons: record.buttons,
        updatedAt: record.updatedAt,
        ownedByCompany,
        canEdit: ownedByCompany && statusEditable,
        canDelete: ownedByCompany,
        lockReason,
    }
}
