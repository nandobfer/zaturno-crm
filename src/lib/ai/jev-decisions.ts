import { z } from "zod"

/**
 * Decisões com o JEV (módulo PURO): tipos do contrato System One, a entrada da ferramenta
 * `consultar_jev` (genérica, para qualquer agente) e a leitura das respostas.
 */

/**
 * Texto ou estrutura (a API aceita string, objeto ou array em `instructions` e nos critérios; o
 * objeto separa a pergunta dos dados e das definições, como `what`, `not_for` e `examples`).
 */
export type JevText = string | { [key: string]: JevStructured }
type JevStructured = string | number | boolean | null | JevStructured[] | { [key: string]: JevStructured }

/** Critério de uma questão `noul` (o que conta como sim e como não). */
export interface JevNoulCriteria {
    true: JevText
    false: JevText
}

export type JevQuestion =
    | { type: "noul"; instructions: JevText; criteria?: JevNoulCriteria }
    | { type: "choice"; instructions: JevText; criteria: Record<string, JevText> }
    | { type: "score"; instructions: JevText; criteria: JevText[] }

export interface JevNoulAnswer {
    type: "noul"
    /** Probabilidade de "sim" (0 a 1). */
    noul: number
}

export interface JevChoiceAnswer {
    type: "choice"
    choice: string
    confidence: number
    probabilities: Record<string, number>
}

export interface JevScoreAnswer {
    type: "score"
    score: number
    confidence: number
    probabilities: Record<string, number>
}

export type JevAnswer = JevNoulAnswer | JevChoiceAnswer | JevScoreAnswer

/**
 * Três faixas: o JEV só decide quando está seguro. Um `noul` perto de 0,5 é dúvida (sim e não
 * parecidos), não intensidade média; no meio, quem chama decide sem o JEV.
 */
export type JevBand = "sim" | "nao" | "incerto"

export interface JevBandThresholds {
    /** A partir deste valor (inclusive) é "sim". */
    sim: number
    /** Até este valor (inclusive) é "não". */
    nao: number
}

export function classifyNoul(value: number, thresholds: JevBandThresholds): JevBand {
    if (value >= thresholds.sim) return "sim"
    if (value <= thresholds.nao) return "nao"
    return "incerto"
}

export const JEV_BAND_LABELS: Record<JevBand, string> = { sim: "sim", nao: "não", incerto: "incerto" }

/** Limiares da ferramenta `consultar_jev` (sim/não; em escolha e nota, a confiança mínima é `sim`). */
export const JEV_TOOL_THRESHOLDS: JevBandThresholds = { sim: 0.7, nao: 0.3 }

/** Nome da ferramenta de decisão oferecida aos agentes. */
export const JEV_TOOL_NAME = "consultar_jev"

export const JEV_DECISION_TYPES = ["sim_nao", "escolha", "nota"] as const

/** Entrada da ferramenta `consultar_jev` (o agente formula a pergunta; o estado é montado pelo CRM). */
export const consultarJevInputSchema = z.object({
    pergunta: z.string().trim().min(3).max(500).describe("A decisão a tomar, como pergunta objetiva sobre a conversa (ex.: \"O cliente está pedindo para falar com uma pessoa?\")"),
    tipo: z.enum(JEV_DECISION_TYPES).describe("sim_nao = pergunta de sim ou não; escolha = escolher UMA entre as opções; nota = posição numa escala ordenada"),
    opcoes: z
        .array(z.object({ id: z.string().trim().min(1).max(60), descricao: z.string().trim().min(1).max(300) }))
        .max(12)
        .nullable()
        .describe("escolha: as opções (id curto + quando vale). nota: os níveis da escala, do menor ao maior (só a descrição conta). sim_nao: null"),
    criterios: z.object({ sim: z.string().trim().max(300), nao: z.string().trim().max(300) }).nullable().describe("sim_nao (opcional): o que conta como sim e como não"),
})

export type ConsultarJevInput = z.infer<typeof consultarJevInputSchema>

/** Pergunta do agente → questão tipada do JEV. `null` quando faltam as opções exigidas pelo tipo. */
export function toJevQuestion(input: ConsultarJevInput): JevQuestion | null {
    const opcoes = (input.opcoes ?? []).filter((option) => option.id && option.descricao)
    if (input.tipo === "sim_nao") {
        return input.criterios?.sim && input.criterios.nao ? { type: "noul", instructions: input.pergunta, criteria: { true: input.criterios.sim, false: input.criterios.nao } } : { type: "noul", instructions: input.pergunta }
    }
    if (input.tipo === "escolha") {
        if (opcoes.length < 2) return null
        return { type: "choice", instructions: input.pergunta, criteria: Object.fromEntries(opcoes.map((option) => [option.id, option.descricao])) }
    }
    if (opcoes.length < 2) return null
    return { type: "score", instructions: input.pergunta, criteria: opcoes.map((option) => option.descricao) }
}

const pct = (value: number) => `${Math.round(value * 100)}%`

/** Faixa de uma resposta: `noul` pelos limiares; escolha e nota pela confiança (≥ `sim`). */
export function bandOf(answer: JevAnswer, thresholds: JevBandThresholds): JevBand {
    if (answer.type === "noul") return classifyNoul(answer.noul, thresholds)
    return answer.confidence >= thresholds.sim ? "sim" : "incerto"
}

/** Resposta legível (vai ao modelo e ao rastro). */
export function describeJevAnswer(answer: JevAnswer, thresholds: JevBandThresholds = JEV_TOOL_THRESHOLDS): string {
    if (answer.type === "noul") return `${JEV_BAND_LABELS[classifyNoul(answer.noul, thresholds)]} (probabilidade de sim ${pct(answer.noul)})`
    if (answer.type === "choice") return `${answer.choice} (confiança ${pct(answer.confidence)})`
    return `nível ${answer.score} (confiança ${pct(answer.confidence)})`
}

export type JevToolResult =
    | { decisao: string | boolean | number; detalhe: string; vinculante: true; orientacao: string }
    | { incerto: true; detalhe: string; orientacao: string }

/** Resultado devolvido ao modelo: seguro é vinculante; incerto, o agente decide sozinho. */
export function jevToolResult(answer: JevAnswer, thresholds: JevBandThresholds = JEV_TOOL_THRESHOLDS): JevToolResult {
    const detalhe = describeJevAnswer(answer, thresholds)
    const band = bandOf(answer, thresholds)
    if (band === "incerto") return { incerto: true, detalhe, orientacao: "O JEV não tem certeza: decida você mesmo." }
    const decisao = answer.type === "noul" ? band === "sim" : answer.type === "choice" ? answer.choice : answer.score
    return { decisao, detalhe, vinculante: true, orientacao: "Siga esta decisão do JEV." }
}
