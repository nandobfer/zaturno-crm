import type { MessageContent } from "@/lib/db/models/Message"
import type { SendableTemplateDto } from "../types"

/**
 * Variáveis e renderização dos templates enviados pelo atendimento (puro: cliente e servidor).
 * Corpo e cabeçalho numeram de forma independente (`{{1}}`...), como na Meta. Botão de URL com
 * `{{1}}` pede o sufixo; botão "copiar código" pede o código.
 */

const NUMBERED = /\{\{\s*(\d+)\s*\}\}/g

export function numberedVariables(text: string): number[] {
    return [...new Set([...text.matchAll(NUMBERED)].map((match) => Number(match[1])))].sort((a, b) => a - b)
}

export function renderVariables(text: string, values: Record<string, string | undefined> | readonly (string | undefined)[]): string {
    return text.replace(NUMBERED, (match, raw: string) => {
        const value = Array.isArray(values) ? values[Number(raw) - 1] : (values as Record<string, string | undefined>)[raw]
        return value?.trim() ? value.trim() : match
    })
}

export type TemplateField =
    | { key: string; kind: "body"; number: number; label: string; example: string }
    | { key: string; kind: "header"; number: number; label: string; example: string }
    | { key: string; kind: "button"; index: number; subType: "url" | "copy_code"; label: string; example: string }

/** Campos que o atendente precisa preencher, na ordem de exibição. */
export function templateFields(template: SendableTemplateDto): TemplateField[] {
    const fields: TemplateField[] = []
    if (template.header?.format === "TEXT") {
        for (const number of numberedVariables(template.header.text)) {
            fields.push({ key: `header.${number}`, kind: "header", number, label: `Cabeçalho {{${number}}}`, example: template.header.example ?? "" })
        }
    }
    for (const number of numberedVariables(template.body)) {
        fields.push({ key: `body.${number}`, kind: "body", number, label: `{{${number}}}`, example: template.bodyExamples[number - 1] ?? "" })
    }
    template.buttons.forEach((button, index) => {
        if (button.type === "URL" && button.url && numberedVariables(button.url).length > 0) {
            fields.push({ key: `button.${index}`, kind: "button", index, subType: "url", label: `Final do link “${button.text}”`, example: button.example ?? "" })
        }
        if (button.type === "COPY_CODE") fields.push({ key: `button.${index}`, kind: "button", index, subType: "copy_code", label: "Código para copiar", example: button.example ?? "" })
    })
    return fields
}

export const MEDIA_HEADER_TYPE = { IMAGE: "image", VIDEO: "video", DOCUMENT: "document" } as const

export interface TemplateValues {
    parametros: Record<string, string>
    parametrosCabecalho?: Record<string, string>
    parametrosBotoes?: Array<{ index: number; subType: "url" | "copy_code"; value: string }>
}

/** Campos obrigatórios ainda vazios (chaves de `templateFields`). */
export function missingFields(template: SendableTemplateDto, values: TemplateValues): TemplateField[] {
    return templateFields(template).filter((field) => {
        if (field.kind === "body") return !values.parametros[String(field.number)]?.trim()
        if (field.kind === "header") return !values.parametrosCabecalho?.[String(field.number)]?.trim()
        return !values.parametrosBotoes?.find((item) => item.index === field.index)?.value.trim()
    })
}

/** Conteúdo gravado/exibido do template, com as variáveis já trocadas (sem a mídia do cabeçalho). */
export function templateContent(template: SendableTemplateDto, values: TemplateValues): MessageContent {
    const numbers = numberedVariables(template.body)
    const max = numbers.length ? numbers[numbers.length - 1]! : 0
    const parametros = Array.from({ length: max }, (_, index) => values.parametros[String(index + 1)]?.trim() ?? "")
    return {
        templateId: template.templateId,
        templateName: template.name,
        language: template.language,
        texto: renderVariables(template.body, values.parametros),
        parametros,
        ...(template.header?.format === "TEXT" ? { cabecalho: renderVariables(template.header.text, values.parametrosCabecalho ?? {}) } : {}),
        ...(values.parametrosCabecalho && Object.keys(values.parametrosCabecalho).length ? { parametrosCabecalho: values.parametrosCabecalho } : {}),
        ...(values.parametrosBotoes?.length ? { parametrosBotoes: values.parametrosBotoes } : {}),
        ...(template.footer ? { rodape: template.footer } : {}),
        ...(template.buttons.length
            ? {
                  botoesTemplate: template.buttons.map((button, index) => {
                      const suffix = values.parametrosBotoes?.find((item) => item.index === index && item.subType === "url")?.value
                      return {
                          type: button.type,
                          text: button.type === "COPY_CODE" ? "Copiar código" : button.text,
                          ...(button.url ? { url: suffix ? renderVariables(button.url, [suffix]) : button.url } : {}),
                          ...(button.phoneNumber ? { phoneNumber: button.phoneNumber } : {}),
                      }
                  }),
              }
            : {}),
    }
}

/** Dados do CRM oferecidos para preencher variáveis (só os que existem). */
export function templateShortcuts(data: { contactName?: string | null; clientName?: string | null; userName?: string | null; companyName?: string | null }): Array<{ label: string; value: string }> {
    const contact = data.contactName?.trim()
    const items = [
        { label: "Nome do contato", value: contact },
        { label: "Primeiro nome do contato", value: contact?.split(/\s+/)[0] },
        { label: "Cliente (razão social)", value: data.clientName?.trim() },
        { label: "Seu nome", value: data.userName?.trim() },
        { label: "Empresa", value: data.companyName?.trim() },
    ]
    // Sem valor fica de fora; primeiro nome só aparece quando difere do nome completo.
    return items.filter((item): item is { label: string; value: string } => Boolean(item.value) && !(item.label === "Primeiro nome do contato" && item.value === contact))
}
