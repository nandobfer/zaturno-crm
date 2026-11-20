import type { LucideIcon } from "lucide-react"
import type { WhatsAppTemplateDto } from "@/features/settings/types"

/**
 * Mapa de variáveis de template (puro: tela e servidor), compartilhado pela campanha e pela Nova
 * conversa. Cada variável do template (`{{n}}` do corpo e do cabeçalho de texto, sufixo do botão de
 * URL dinâmica e código do botão "copiar código") recebe uma ORIGEM do catálogo de quem usa
 * (`SourceCatalog`) ou texto livre.
 */

export type TemplateShape = Pick<WhatsAppTemplateDto, "header" | "body" | "buttons">

export interface VariableSource<T extends string = string> {
    tipo: T
    campo?: string
    valor?: string
    seVazio?: string
}

/** Origens disponíveis numa tela. `texto` (texto livre) não tem campos. */
export interface SourceCatalog<T extends string = string> {
    /** Ordem de exibição, com `texto` por último. */
    order: readonly T[]
    labels: Record<T, string>
    fields: Partial<Record<T, Record<string, string>>>
    icons: Record<T, LucideIcon>
    /** Origens que mudam por destinatário (campanha): pedem o valor para quando o dado estiver vazio. */
    perRecipient: readonly T[]
}

export const TEXT_SOURCE = "texto"

const NUMBERED = /\{\{\s*(\d+)\s*\}\}/g
export const numberedVariables = (text: string) => [...new Set([...text.matchAll(NUMBERED)].map((match) => Number(match[1])))].sort((a, b) => a - b)

export type TemplateField =
    | { key: string; kind: "header"; number: number; label: string; example: string }
    | { key: string; kind: "body"; number: number; label: string; example: string }
    | { key: string; kind: "button"; index: number; subType: "url" | "copy_code"; label: string; example: string }

/** Variáveis a mapear, na ordem de exibição (chaves `header.n`, `body.n`, `button.i`). */
export function templateFields(template: TemplateShape): TemplateField[] {
    const fields: TemplateField[] = []
    if (template.header?.format === "TEXT") {
        for (const number of numberedVariables(template.header.text)) {
            fields.push({ key: `header.${number}`, kind: "header", number, label: `Cabeçalho {{${number}}}`, example: template.header.examples?.[String(number)] ?? "" })
        }
    }
    for (const number of numberedVariables(template.body.text)) {
        fields.push({ key: `body.${number}`, kind: "body", number, label: `Mensagem {{${number}}}`, example: template.body.examples?.[String(number)] ?? "" })
    }
    template.buttons.forEach((button, index) => {
        if (button.type === "URL" && numberedVariables(button.url).length > 0) {
            fields.push({ key: `button.${index}`, kind: "button", index, subType: "url", label: `Final do link “${button.text}”`, example: button.example ?? "" })
        }
        if (button.type === "COPY_CODE") fields.push({ key: `button.${index}`, kind: "button", index, subType: "copy_code", label: "Código para copiar", example: button.example })
    })
    return fields
}

export type MediaHeaderFormat = "IMAGE" | "VIDEO" | "DOCUMENT"
export const mediaHeaderFormat = (template: Pick<WhatsAppTemplateDto, "header">): MediaHeaderFormat | null =>
    template.header && template.header.format !== "TEXT" ? template.header.format : null

export const fieldsOf = <T extends string>(catalog: SourceCatalog<T>, tipo: T) => Object.entries(catalog.fields[tipo] ?? {})

/** Rótulo do campo da origem (ex.: "Razão social"); texto livre → "Texto livre: …". */
export function sourceFieldLabel<T extends string>(catalog: SourceCatalog<T>, source: VariableSource<T> | undefined): string {
    if (!source) return "Sem origem"
    if (source.tipo === TEXT_SOURCE) return `${catalog.labels[source.tipo]}: ${source.valor ?? ""}`
    return catalog.fields[source.tipo]?.[source.campo ?? ""] ?? catalog.labels[source.tipo]
}

/** "Contato · Primeiro nome do contato", "Texto livre" ou `null` sem origem. */
export function currentSourceText<T extends string>(catalog: SourceCatalog<T>, value: VariableSource<T> | undefined): string | null {
    if (!value) return null
    if (value.tipo === TEXT_SOURCE) return catalog.labels[value.tipo]
    const field = catalog.fields[value.tipo]?.[value.campo ?? ""]
    return field ? `${catalog.labels[value.tipo]} · ${field}` : catalog.labels[value.tipo]
}

/** Origem completa: texto preenchido ou campo existente no catálogo. */
export function isSourceComplete<T extends string>(catalog: SourceCatalog<T>, source: VariableSource<T>): boolean {
    if (source.tipo === TEXT_SOURCE) return Boolean(source.valor?.trim())
    return Boolean(source.campo && catalog.fields[source.tipo] && source.campo in (catalog.fields[source.tipo] ?? {}))
}

/** Texto com as variáveis trocadas pelo `resolve`; sem valor, mostra o rótulo da origem entre colchetes. */
export function renderMapped<T extends string>(
    text: string,
    kind: "header" | "body",
    variaveis: Record<string, VariableSource<T>> | undefined,
    resolve: (source: VariableSource<T>) => string | null,
    label: (source: VariableSource<T>) => string,
): string {
    return text.replace(NUMBERED, (match, raw: string) => {
        const source = variaveis?.[`${kind}.${raw}`]
        if (!source) return match
        const resolved = resolve(source)
        return resolved === null || resolved === "" ? `[${label(source)}]` : resolved
    })
}
