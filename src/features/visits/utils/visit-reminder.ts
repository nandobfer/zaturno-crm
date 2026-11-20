import { templateFields, type TemplateShape, type VariableSource } from "@/features/whatsapp/template-mapping/utils/variables"

/**
 * Lembrete da visita esquecida (issue #51, puro): origens das variáveis do template usado fora da janela de
 * 24 h e os parâmetros do envio. O destinatário é o vendedor.
 */

export const VISIT_REMINDER_SOURCE_TYPES = ["vendedor", "visita", "empresa", "texto"] as const
export type VisitReminderSourceType = (typeof VISIT_REMINDER_SOURCE_TYPES)[number]

export const VISIT_REMINDER_SOURCE_LABELS: Record<VisitReminderSourceType, string> = { vendedor: "Vendedor", visita: "Visita", empresa: "Empresa", texto: "Texto livre" }

export const VISIT_REMINDER_FIELDS: Partial<Record<VisitReminderSourceType, Record<string, string>>> = {
    vendedor: { nome: "Nome do vendedor", primeiroNome: "Primeiro nome do vendedor" },
    visita: { cliente: "Cliente da visita", checkin: "Horário do check-in (ex.: 09:30)", link: "Link do Meu dia" },
    empresa: { nome: "Nome da empresa" },
}

export interface VisitReminderValues {
    vendedor: { nome: string }
    visita: { cliente: string; checkin: string; link: string }
    empresa: { nome: string }
}

export function resolveVisitReminderSource(source: VariableSource<VisitReminderSourceType>, values: VisitReminderValues): string | null {
    switch (source.tipo) {
        case "texto":
            return source.valor?.trim() ?? ""
        case "vendedor":
            if (source.campo === "primeiroNome") return values.vendedor.nome.trim().split(/\s+/)[0] ?? ""
            return source.campo === "nome" ? values.vendedor.nome : null
        case "empresa":
            return source.campo === "nome" ? values.empresa.nome : null
        case "visita": {
            const campo = source.campo as keyof VisitReminderValues["visita"] | undefined
            if (!campo || !(campo in values.visita)) return null
            return values.visita[campo]
        }
    }
}

export const VISIT_REMINDER_EXAMPLE: VisitReminderValues = {
    vendedor: { nome: "Ana Souza" },
    visita: { cliente: "Agropecuária Boa Safra", checkin: "09:30", link: "https://crm.exemplo.com.br/empresa/meu-dia" },
    empresa: { nome: "Sua empresa" },
}

export interface TemplateParameters {
    parameters: Record<string, string>
    headerParameters: Record<string, string>
    buttonParameters: Array<{ index: number; subType: "url" | "copy_code"; value: string }>
}

/** Variáveis do template com os valores; vazia vira "-" para a Meta aceitar. */
export function visitReminderTemplateParameters(template: TemplateShape, variaveis: Record<string, VariableSource<VisitReminderSourceType>>, values: VisitReminderValues): TemplateParameters {
    const out: TemplateParameters = { parameters: {}, headerParameters: {}, buttonParameters: [] }
    for (const field of templateFields(template)) {
        const source = variaveis[field.key]
        const value = (source ? resolveVisitReminderSource(source, values) : null)?.trim() || "-"
        if (field.kind === "body") out.parameters[String(field.number)] = value
        else if (field.kind === "header") out.headerParameters[String(field.number)] = value
        else out.buttonParameters.push({ index: field.index, subType: field.subType, value })
    }
    return out
}

/** Pendências do mapa (variável sem origem completa), para recusar ao salvar. */
export function visitReminderMappingIssues(template: TemplateShape, variaveis: Record<string, VariableSource<VisitReminderSourceType>>): string[] {
    return templateFields(template).flatMap((field) => {
        const source = variaveis[field.key]
        if (!source) return [`escolha a origem de ${field.label}`]
        if (source.tipo === "texto" ? !source.valor?.trim() : resolveVisitReminderSource(source, VISIT_REMINDER_EXAMPLE) === null) return [`complete a origem de ${field.label}`]
        return []
    })
}
