import type { WhatsAppTemplateDto } from "@/features/settings/types"
import { mediaHeaderFormat, renderMapped, templateFields, type TemplateField } from "@/features/whatsapp/template-mapping/utils/variables"

export { mediaHeaderFormat, numberedVariables, type MediaHeaderFormat } from "@/features/whatsapp/template-mapping/utils/variables"

/**
 * Variáveis do template da campanha (puro: assistente e servidor). Cada variável do template
 * (`{{n}}` do corpo e do cabeçalho de texto, sufixo do botão de URL dinâmica e código do botão
 * "copiar código") recebe uma ORIGEM: dado do cliente, do contato, do responsável, da campanha,
 * da oferta, da empresa ou texto livre. Origens fixas viram as variáveis comuns do disparo; as
 * que mudam por cliente viram as variáveis de cada destinatário (`add_campaign_recipients`).
 */

export const VARIABLE_SOURCE_TYPES = ["cliente", "contato", "responsavel", "campanha", "oferta", "empresa", "texto"] as const
export type VariableSourceType = (typeof VARIABLE_SOURCE_TYPES)[number]

export const VARIABLE_FIELDS = {
    cliente: { razaoSocial: "Razão social", nomeFantasia: "Nome fantasia", cidade: "Cidade", uf: "UF" },
    contato: { nome: "Nome do contato", primeiroNome: "Primeiro nome do contato" },
    responsavel: { vendedor: "Vendedor do cliente", filial: "Filial do cliente" },
    campanha: { nome: "Nome da campanha" },
    oferta: { nome: "Nome da oferta", fimVigencia: "Fim da vigência da oferta" },
    empresa: { nome: "Nome da empresa" },
} as const satisfies Record<Exclude<VariableSourceType, "texto">, Record<string, string>>

export const SOURCE_TYPE_LABEL: Record<VariableSourceType, string> = {
    cliente: "Cliente",
    contato: "Contato",
    responsavel: "Responsável",
    campanha: "Campanha",
    oferta: "Oferta",
    empresa: "Empresa",
    texto: "Texto livre",
}

/** Origens que mudam por destinatário: exigem um valor para quando o dado estiver vazio. */
export const PER_RECIPIENT_TYPES: readonly VariableSourceType[] = ["cliente", "contato", "responsavel"]

export interface VariableSource {
    tipo: VariableSourceType
    campo?: string
    valor?: string
    seVazio?: string
}

export interface CampaignTemplateValue {
    templateId: string
    nome: string
    idioma: string
    categoria: "MARKETING" | "UTILITY"
    variaveis?: Record<string, VariableSource>
    midiaCabecalho?: { storageKey: string; fileName: string; mimeType: string } | null
}

const NUMBERED = /\{\{\s*(\d+)\s*\}\}/g

export type CampaignTemplateField = TemplateField

/** Variáveis a mapear, na ordem de exibição (chaves `header.n`, `body.n`, `button.i`). */
export const campaignTemplateFields = (template: Pick<WhatsAppTemplateDto, "header" | "body" | "buttons">): CampaignTemplateField[] => templateFields(template)

/** Rótulo curto da chave da variável (`body.1` → "{{1}}", `header.1` → "Cabeçalho {{1}}", `button.0` → "Botão 1"). */
export function variableKeyLabel(key: string): string {
    const [kind, raw] = key.split(".")
    if (kind === "header") return `Cabeçalho {{${raw}}}`
    if (kind === "button") return `Botão ${Number(raw) + 1}`
    return `{{${raw}}}`
}

/** Rótulo da origem (ex.: "Razão social", "Texto livre: Olá"). */
export function sourceLabel(source: VariableSource | undefined): string {
    if (!source) return "Sem origem"
    if (source.tipo === "texto") return `Texto livre: ${source.valor ?? ""}`
    const fields = VARIABLE_FIELDS[source.tipo] as Record<string, string>
    return fields[source.campo ?? ""] ?? SOURCE_TYPE_LABEL[source.tipo]
}

/** Pendências do mapeamento (mensagens pt-BR); vazio = pronto para submeter. */
export function templateMappingIssues(template: Pick<WhatsAppTemplateDto, "header" | "body" | "buttons">, value: CampaignTemplateValue): string[] {
    const issues: string[] = []
    for (const field of campaignTemplateFields(template)) {
        const source = value.variaveis?.[field.key]
        if (!source) issues.push(`${field.label}: escolha a origem`)
        else if (source.tipo === "texto" ? !source.valor?.trim() : !(source.campo && source.campo in VARIABLE_FIELDS[source.tipo])) issues.push(`${field.label}: complete a origem`)
        else if (PER_RECIPIENT_TYPES.includes(source.tipo) && !source.seVazio?.trim()) issues.push(`${field.label}: informe o valor para quando o dado estiver vazio`)
    }
    if (mediaHeaderFormat(template) && !value.midiaCabecalho) issues.push("Envie o arquivo do cabeçalho")
    return issues
}

/** A mensagem usa dados da oferta (nome, fim da vigência)? Sem oferta, essas variáveis ficam vazias. */
export function usesOfferData(value: Pick<CampaignTemplateValue, "variaveis"> | null | undefined): boolean {
    return Object.values(value?.variaveis ?? {}).some((source) => source?.tipo === "oferta")
}

/* ----------------------------------------------------------------------- Resolução */

export interface FixedData {
    campanha: { nome: string }
    /** `fimVigencia` vazio quando a oferta tem vigência indeterminada. */
    oferta: { nome: string; fimVigencia: string } | null
    empresa: { nome: string }
}

export interface RecipientData {
    cliente: { razaoSocial: string; nomeFantasia: string | null; cidade: string; uf: string }
    contato: { nome: string }
    responsavel: { vendedor: string | null; filial: string | null }
}

function rawValue(source: VariableSource, fixed: FixedData | null, recipient: RecipientData | null): string | null {
    const campo = source.campo ?? ""
    switch (source.tipo) {
        case "texto":
            return source.valor ?? ""
        case "campanha":
            return fixed?.campanha.nome ?? null
        case "empresa":
            return fixed?.empresa.nome ?? null
        case "oferta":
            return fixed ? (fixed.oferta?.[campo as keyof NonNullable<FixedData["oferta"]>] ?? "") : null
        case "cliente":
            return recipient ? (recipient.cliente[campo as keyof RecipientData["cliente"]] ?? "") : null
        case "contato":
            if (!recipient) return null
            return campo === "primeiroNome" ? (recipient.contato.nome.trim().split(/\s+/)[0] ?? "") : recipient.contato.nome
        case "responsavel":
            return recipient ? (recipient.responsavel[campo as keyof RecipientData["responsavel"]] ?? "") : null
    }
}

/** Valor da variável; `null` quando o dado ainda não é conhecido (ex.: prévia sem cliente). */
export function resolveSource(source: VariableSource, fixed: FixedData | null, recipient: RecipientData | null): string | null {
    const raw = rawValue(source, fixed, recipient)
    if (raw === null) return null
    const value = raw.trim()
    return value || source.seVazio?.trim() || ""
}

export interface TemplateParameters {
    parameters: Record<string, string>
    headerParameters: Record<string, string>
    buttonParameters: Array<{ index: number; subType: "url" | "copy_code"; value: string }>
}

function collect(template: Pick<WhatsAppTemplateDto, "header" | "body" | "buttons">, value: CampaignTemplateValue, pick: (source: VariableSource) => string | null): TemplateParameters {
    const out: TemplateParameters = { parameters: {}, headerParameters: {}, buttonParameters: [] }
    for (const field of campaignTemplateFields(template)) {
        const source = value.variaveis?.[field.key]
        if (!source) continue
        const resolved = pick(source)
        if (resolved === null) continue
        if (field.kind === "body") out.parameters[String(field.number)] = resolved
        else if (field.kind === "header") out.headerParameters[String(field.number)] = resolved
        else out.buttonParameters.push({ index: field.index, subType: field.subType, value: resolved })
    }
    return out
}

/** Variáveis comuns do disparo (origens fixas: campanha, oferta, empresa, texto). */
export function commonParameters(template: Pick<WhatsAppTemplateDto, "header" | "body" | "buttons">, value: CampaignTemplateValue, fixed: FixedData): TemplateParameters {
    return collect(template, value, (source) => (PER_RECIPIENT_TYPES.includes(source.tipo) ? null : resolveSource(source, fixed, null)))
}

/** Variáveis de um destinatário (origens do cliente, contato e responsável). */
export function recipientParameters(template: Pick<WhatsAppTemplateDto, "header" | "body" | "buttons">, value: CampaignTemplateValue, recipient: RecipientData): TemplateParameters {
    return collect(template, value, (source) => (PER_RECIPIENT_TYPES.includes(source.tipo) ? resolveSource(source, null, recipient) : null))
}

/** Texto com as variáveis trocadas; sem valor conhecido, mostra o rótulo da origem entre colchetes. */
export function renderWithSources(text: string, kind: "header" | "body", value: CampaignTemplateValue, fixed: FixedData | null, recipient: RecipientData | null): string {
    return renderMapped(text, kind, value.variaveis, (source) => resolveSource(source, fixed, recipient), sourceLabel)
}

/**
 * Texto com só as variáveis COMUNS aplicadas; as do destinatário continuam como `{{n}}` (o texto
 * gravado no disparo, completado por destinatário quando o envio acontece).
 */
export function renderCommon(text: string, kind: "header" | "body", value: CampaignTemplateValue, fixed: FixedData): string {
    return text.replace(NUMBERED, (match, raw: string) => {
        const source = value.variaveis?.[`${kind}.${raw}`]
        if (!source || PER_RECIPIENT_TYPES.includes(source.tipo)) return match
        return resolveSource(source, fixed, null) ?? match
    })
}
