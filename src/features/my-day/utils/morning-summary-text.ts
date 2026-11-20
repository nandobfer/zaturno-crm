import { templateFields, type TemplateShape, type VariableSource } from "@/features/whatsapp/template-mapping/utils/variables"
import { hourLabel } from "@/features/agenda/utils/format"
import { SUMMARY_TEXT_ITEMS } from "../constants"
import type { WhoToServeReason } from "../types"
import { resolveMorningSummarySource, type MorningSummarySourceType, type MorningSummaryValues } from "./morning-summary-catalog"
import { reasonLabel } from "./who-to-serve-reasons"

/** Mensagem do resumo matinal (issue #90), pura: o texto completo (janela aberta) e as variáveis do template. */

export interface MorningSummaryContent {
    vendedorNome: string
    /** "segunda, 27/10". */
    dataTexto: string
    link: string
    compromissos: Array<{ inicio: string; tipoNome: string; clientNome: string }>
    tarefas: Array<{ titulo: string; clientNome: string; atrasada: boolean }>
    tarefasTotal: number
    clientes: Array<{ nome: string; motivos: readonly WhoToServeReason[] }>
    clientesTotal: number
}

export const isEmptySummary = (content: Pick<MorningSummaryContent, "compromissos" | "tarefasTotal" | "clientesTotal">) =>
    content.compromissos.length === 0 && content.tarefasTotal === 0 && content.clientesTotal === 0

function section<T>(title: string, items: readonly T[], total: number, line: (item: T) => string): string[] {
    if (total === 0) return []
    const shown = items.slice(0, SUMMARY_TEXT_ITEMS).map((item) => `• ${line(item)}`)
    const rest = total - shown.length
    return [`*${title} (${total})*`, ...shown, ...(rest > 0 ? [`e mais ${rest}`] : []), ""]
}

/** Texto completo, com formatação do WhatsApp (negrito com `*`). */
export function morningSummaryText(content: MorningSummaryContent): string {
    const firstName = content.vendedorNome.trim().split(/\s+/)[0] ?? ""
    const lines = [
        `Bom dia, ${firstName}! Este é o seu dia (${content.dataTexto}):`,
        "",
        ...section("Compromissos de hoje", content.compromissos, content.compromissos.length, (item) => `${hourLabel(item.inicio)} · ${item.tipoNome} · ${item.clientNome}`),
        ...section("Tarefas até hoje", content.tarefas, content.tarefasTotal, (item) => `${item.titulo} · ${item.clientNome}${item.atrasada ? " (atrasada)" : ""}`),
        ...section("Quem atender hoje", content.clientes, content.clientesTotal, (item) => `${item.nome} · ${item.motivos.map(reasonLabel).join(", ")}`),
    ]
    if (content.link) lines.push(`Abra o Meu dia: ${content.link}`)
    return lines.join("\n").trim()
}

export function morningSummaryValues(content: MorningSummaryContent, empresaNome: string): MorningSummaryValues {
    return {
        vendedor: { nome: content.vendedorNome },
        resumo: { data: content.dataTexto, compromissos: content.compromissos.length, tarefas: content.tarefasTotal, clientes: content.clientesTotal, link: content.link },
        empresa: { nome: empresaNome },
    }
}

export interface MorningSummaryTemplateParameters {
    parameters: Record<string, string>
    headerParameters: Record<string, string>
    buttonParameters: Array<{ index: number; subType: "url" | "copy_code"; value: string }>
}

/** Variáveis do template com os valores do dia; variável sem origem (ou vazia) vira "-" para a Meta aceitar. */
export function morningSummaryTemplateParameters(template: TemplateShape, variaveis: Record<string, VariableSource<MorningSummarySourceType>>, values: MorningSummaryValues): MorningSummaryTemplateParameters {
    const out: MorningSummaryTemplateParameters = { parameters: {}, headerParameters: {}, buttonParameters: [] }
    for (const field of templateFields(template)) {
        const source = variaveis[field.key]
        const value = (source ? resolveMorningSummarySource(source, values) : null)?.trim() || "-"
        if (field.kind === "body") out.parameters[String(field.number)] = value
        else if (field.kind === "header") out.headerParameters[String(field.number)] = value
        else out.buttonParameters.push({ index: field.index, subType: field.subType, value })
    }
    return out
}

/** Pendências do mapa (variável sem origem completa), para recusar ao salvar. */
export function morningSummaryMappingIssues(template: TemplateShape, variaveis: Record<string, VariableSource<MorningSummarySourceType>>): string[] {
    return templateFields(template).flatMap((field) => {
        const source = variaveis[field.key]
        if (!source) return [`escolha a origem de ${field.label}`]
        if (source.tipo === "texto" ? !source.valor?.trim() : resolveMorningSummarySource(source, { vendedor: { nome: "x" }, resumo: { data: "x", compromissos: 0, tarefas: 0, clientes: 0, link: "x" }, empresa: { nome: "x" } }) === null) {
            return [`complete a origem de ${field.label}`]
        }
        return []
    })
}
