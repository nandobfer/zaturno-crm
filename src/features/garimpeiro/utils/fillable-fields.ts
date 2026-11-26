import { normalizeText } from "@/lib/constants/ufs"
import type { CustomFieldType } from "@/features/custom-fields/constants"
import type { CustomFieldDto } from "@/features/custom-fields/types"

/**
 * Campos personalizados do cliente que o Agente Garimpeiro preenche na entrega (ZC-54) — módulo PURO. Só os ativos
 * preenchidos pelas pessoas e sem permissão própria: os da fonte são da fonte dona e os com permissão (crédito) não
 * vão para a IA. Obrigatório/opcional vem da própria definição do campo (Ficha do cliente).
 */
export function garimpeiroFillableFields(defs: readonly CustomFieldDto[]): CustomFieldDto[] {
    return defs.filter((def) => !def.arquivado && def.preenchidoPor === "usuarios" && !def.permissao)
}

/** Como o agente deve escrever o valor de cada tipo (o validador do cadastro aceita estes formatos). */
export const CUSTOM_FIELD_TYPE_TEXT: Record<CustomFieldType, string> = {
    texto: "texto",
    numero: "número",
    moeda: "valor em reais",
    data: "data dd/mm/aaaa",
    sim_nao: "sim ou não",
    lista: "lista, uma opção",
    lista_multipla: "lista múltipla, uma ou mais opções",
}

export interface GarimpeiroFieldInput {
    chave: string
    valores: string[]
}

/**
 * Converte o que o agente mandou (`[{ chave, valores }]`) no objeto `campos` do cadastro: lista múltipla leva todos os
 * valores; os demais tipos, exatamente um. Chave fora dos campos preenchíveis ou repetida é recusada.
 */
export function toCustomFieldInput(defs: readonly CustomFieldDto[], campos: readonly GarimpeiroFieldInput[]): { ok: true; campos: Record<string, unknown> } | { ok: false; erro: string } {
    const byKey = new Map(defs.map((def) => [def.chave, def]))
    const result: Record<string, unknown> = {}
    for (const item of campos) {
        const def = byKey.get(item.chave)
        if (!def) return { ok: false, erro: `Campo desconhecido ou que o agente não preenche: ${item.chave}. Use só as chaves da lista "Campos da ficha do cliente"` }
        if (item.chave in result) return { ok: false, erro: `O campo ${def.rotulo} foi enviado mais de uma vez` }
        const valores = item.valores.map((valor) => valor.trim()).filter(Boolean)
        if (def.tipo === "lista_multipla") {
            result[item.chave] = valores
            continue
        }
        if (valores.length > 1) return { ok: false, erro: `${def.rotulo} aceita um só valor` }
        result[item.chave] = valores[0] ?? null
    }
    return { ok: true, campos: result }
}

/** Dado livre que é, na verdade, um campo da ficha (mesma chave ou rótulo, sem acento/caixa). */
export function fieldForFreeData<T extends Pick<CustomFieldDto, "chave" | "rotulo">>(defs: readonly T[], free: { id: string; rotulo?: string | null }): T | null {
    const names = [free.id, free.rotulo ?? ""].map(normalizeText).filter(Boolean)
    return defs.find((def) => names.includes(normalizeText(def.chave)) || names.includes(normalizeText(def.rotulo))) ?? null
}
