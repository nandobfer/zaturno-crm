import type { RawImportRow } from "@/features/spreadsheet-import/types"
import { cellText, normalizeHeader, type TemplateColumn } from "@/features/spreadsheet-import/utils/spreadsheet"
import type { CustomFieldDto } from "../types"

/**
 * Campos personalizados na planilha de clientes (ADR 0002, fase 3c): uma coluna por campo das
 * pessoas, com o rótulo no cabeçalho. Rótulo que colide com uma coluna fixa (ou com outro campo)
 * ganha a chave entre parênteses.
 */

export interface CustomFieldColumn {
    def: CustomFieldDto
    header: string
    /** Cabeçalho normalizado (como a leitura da planilha entrega a célula). */
    key: string
}

export function customFieldColumns(defs: readonly CustomFieldDto[], reservedHeaders: readonly string[]): CustomFieldColumn[] {
    const taken = new Set(reservedHeaders.map(normalizeHeader))
    return defs.map((def) => {
        let header = def.rotulo
        if (taken.has(normalizeHeader(header))) header = `${def.rotulo} (${def.chave})`
        const key = normalizeHeader(header)
        taken.add(key)
        return { def, header, key }
    })
}

const EXAMPLE: Record<CustomFieldDto["tipo"], (def: CustomFieldDto) => string> = {
    texto: () => "Texto livre",
    numero: () => "10",
    moeda: () => "1.234,56",
    data: () => "31/12/2026",
    sim_nao: () => "Sim",
    lista: (def) => def.opcoes[0] ?? "Opção",
    lista_multipla: (def) => def.opcoes.slice(0, 2).join(", ") || "Opção A, Opção B",
}

export function customFieldTemplateColumns(columns: readonly CustomFieldColumn[]): TemplateColumn[] {
    return columns.map(({ def, header }) => ({ header, example: EXAMPLE[def.tipo](def), width: Math.max(14, header.length + 2) }))
}

/**
 * Valores crus dos campos numa linha, pela chave do campo. Célula vazia fica de FORA (não apaga o que o
 * cliente já tem); lista múltipla separa por vírgula ou ponto e vírgula.
 */
export function readCustomFieldCells(row: RawImportRow, columns: readonly CustomFieldColumn[]): Record<string, unknown> {
    const values: Record<string, unknown> = {}
    for (const { def, key } of columns) {
        const raw = row[key]
        if (raw === null || raw === undefined || cellText(row, key) === "") continue
        if (def.tipo === "lista_multipla") values[def.chave] = cellText(row, key).split(/[,;]/).map((item) => item.trim()).filter(Boolean)
        else if (typeof raw === "number" || typeof raw === "boolean") values[def.chave] = raw
        else values[def.chave] = cellText(row, key)
    }
    return values
}
