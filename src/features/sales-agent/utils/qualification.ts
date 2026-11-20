import type { InfoOrigin } from "../constants"

/**
 * Informações qualificadas pelo agente (módulo PURO): o rótulo fica curto e sem o valor, e "a
 * confirmar" vira `confirmada: false` — o modelo às vezes repete o valor ou a marca no rótulo
 * ("Quantidade de pneus: 4", "uso a confirmar"), o que duplicava o Resumo do agente.
 */

export interface QualifiedLine {
    perguntaId?: string | null
    informacao: string
    valor: string
    origem: InfoOrigin
    confirmada: boolean
}

/** Pergunta do roteiro (só o que serve de rótulo). */
export interface ScriptQuestion {
    id: string
    informacao: string
}

const TO_CONFIRM = /\s*[(\[]?\s*(?:[·\-–,;:]\s*)?\b(?:a\s+confirmar|n[ãa]o\s+confirmad[ao]|pendente\s+de\s+confirma[çc][ãa]o)\b\s*[)\]]?/giu
const PARENTHESES = /\s*\([^)]*\)/g
const EDGE_PUNCTUATION = /^[\s:·\-–,;.]+|[\s:·\-–,;.]+$/g

const fold = (text: string) =>
    text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const capitalize = (text: string) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text)

const clean = (text: string) => text.replace(PARENTHESES, "").replace(/\s+/g, " ").replace(EDGE_PUNCTUATION, "").trim()

/** Rótulo curto de uma pergunta do roteiro: sem exemplos entre parênteses nem a explicação depois da vírgula. */
export function scriptLabel(informacao: string): string {
    return capitalize(clean(informacao).split(/,\s+/)[0] ?? "")
}

/**
 * Rótulo curto, sem o valor e sem "a confirmar" (que vira `confirmada: false`); rótulo vazio usa
 * o da pergunta do roteiro.
 */
export function normalizeQualifiedInfo<T extends QualifiedLine>(info: T, roteiro: readonly ScriptQuestion[] = []): T {
    let confirmada = info.confirmada
    const unmark = (text: string) => {
        const out = text.replace(TO_CONFIRM, " ")
        if (out !== text) confirmada = false
        return out
    }
    const valor = clean(unmark(info.valor)) || info.valor.trim()
    let label = unmark(info.informacao)
    // Valor repetido no fim do rótulo ("Quantidade de pneus: 4"); no meio fica ("Veículo 4x4").
    if (valor) label = clean(label).replace(new RegExp(`\\s*[:=\\-–]?\\s*${escape(valor)}$`, "iu"), "")
    label = clean(label)
    if (!label) {
        const question = info.perguntaId ? roteiro.find((item) => item.id === info.perguntaId) : undefined
        label = question ? scriptLabel(question.informacao) : clean(info.informacao) || "Informação"
    }
    return { ...info, informacao: capitalize(label), valor, confirmada }
}

/** Uma linha do Resumo: "Rótulo: valor", com "· a confirmar" depois do valor quando não confirmado. */
export function qualificationLine(info: Pick<QualifiedLine, "informacao" | "valor" | "confirmada"> & Partial<QualifiedLine>): string {
    const normalized = normalizeQualifiedInfo({ perguntaId: null, origem: "texto", ...info })
    return `${normalized.informacao}: ${normalized.valor}${normalized.confirmada ? "" : " · a confirmar"}`
}

/**
 * Junta o que o modelo registrou no turno ao que já estava registrado: a mesma pergunta (pelo id ou
 * pelo rótulo) é atualizada; o resto entra. Texto e áudio contam como confirmados; foto só quando
 * o cliente confirmou — a marca "a confirmar" no rótulo também desconfirma.
 */
export function mergeQualification<T extends QualifiedLine>(current: readonly T[], next: readonly QualifiedLine[], roteiro: readonly ScriptQuestion[] = []): T[] {
    const out = [...current]
    for (const raw of next) {
        if (!raw.valor?.trim()) continue
        const unmarked = normalizeQualifiedInfo({ ...raw, confirmada: true }, roteiro)
        const confirmada = raw.origem === "foto" ? raw.confirmada && unmarked.confirmada : unmarked.confirmada
        const value = { perguntaId: raw.perguntaId ?? null, informacao: unmarked.informacao, valor: unmarked.valor, origem: raw.origem, confirmada } as T
        const index = out.findIndex((existing) => (value.perguntaId && existing.perguntaId === value.perguntaId) || fold(existing.informacao) === fold(value.informacao))
        if (index >= 0) out[index] = value
        else out.push(value)
    }
    return out
}
