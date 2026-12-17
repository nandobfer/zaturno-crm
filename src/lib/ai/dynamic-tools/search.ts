import Fuse from "fuse.js"
import type { DynamicSearchHit, DynamicToolEntry } from "./types"

/**
 * Busca tolerante a erro de digitação e a acentos (fuse.js) no título, no resumo, no nome, na descrição completa e no
 * rótulo do domínio (a descrição só é indexada; o resultado leva o resumo de uma linha).
 * Recebe SÓ as entradas permitidas no turno: filtrar antes de buscar é a regra de segurança do núcleo.
 * Pedido com várias palavras ("criar tarefa para amanhã"): cada termo conta, e a frase inteira vale um bônus.
 * `preferirDominio` (ZC-91, o domínio da tela aberta): bônus de ordem para quem já casou com a consulta; nunca inclui
 * quem não casou nem avisa o modelo.
 */

const MIN_TERM = 3
const PREFERRED_BONUS = 0.5

export interface SearchToolsQuery {
    consulta: string
    /** Restringe a um domínio; domínio que não está nas entradas devolve lista vazia (sem erro). */
    dominio?: string | null
    /** Domínio que sobe na ordem dos resultados (ex.: o da tela aberta). */
    preferirDominio?: string | null
    limite: number
}

export function searchTools(entries: readonly DynamicToolEntry[], query: SearchToolsQuery): DynamicSearchHit[] {
    const pool = query.dominio ? entries.filter((entry) => entry.domain === query.dominio) : [...entries]
    const text = query.consulta.trim()
    if (pool.length === 0 || query.limite <= 0) return []
    const preferred = query.preferirDominio ?? null
    if (!text) return [...pool.filter((entry) => entry.domain === preferred), ...pool.filter((entry) => entry.domain !== preferred)].slice(0, query.limite).map(hitOf)
    const fuse = new Fuse(pool, {
        keys: [
            { name: "title", weight: 3 },
            { name: "summary", weight: 2 },
            { name: "name", weight: 2 },
            { name: "description", weight: 1 },
            { name: "domainLabel", weight: 1 },
        ],
        threshold: 0.38,
        ignoreLocation: true,
        ignoreDiacritics: true,
        includeScore: true,
    })
    const scores = new Map<string, number>()
    const add = (term: string, bonus: number) => {
        for (const hit of fuse.search(term)) scores.set(hit.item.name, (scores.get(hit.item.name) ?? 0) + (1 - (hit.score ?? 1)) * bonus)
    }
    add(text, 2)
    const terms = [...new Set(text.toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter((term) => term.length >= MIN_TERM))]
    if (terms.length > 1) for (const term of terms) add(term, 1)
    const order = new Map(pool.map((entry, index) => [entry.name, index]))
    const byName = new Map(pool.map((entry) => [entry.name, entry]))
    if (preferred) for (const [name, score] of scores) if (byName.get(name)!.domain === preferred) scores.set(name, score + PREFERRED_BONUS)
    return [...scores.entries()]
        .sort((a, b) => b[1] - a[1] || order.get(a[0])! - order.get(b[0])!)
        .slice(0, query.limite)
        .map(([name]) => hitOf(byName.get(name)!))
}

const hitOf = (entry: DynamicToolEntry): DynamicSearchHit => ({ name: entry.name, title: entry.title, summary: entry.summary, risk: entry.risk })

/** Resumo de uma linha a partir de uma descrição longa: a primeira frase, até `max` caracteres. */
export function oneLineSummary(description: string, max = 160): string {
    const flat = description.replace(/\s+/g, " ").trim()
    const sentence = /^(.+?[.!?])(\s|$)/.exec(flat)?.[1] ?? flat
    return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence
}
