import Fuse from "fuse.js"
import { normalizeSearch } from "@/features/clients/utils/search"
import type { CatalogProduct } from "../engine/types"

/**
 * Busca do catálogo como o Agente Vendedor a usa (módulo PURO). O texto vem do modelo ou do cliente
 * ("tem batata?", "só a batata", "batatas fritas"): tira palavras comuns, reduz o plural, ordena por
 * casamento de palavras (nome pesa mais) e, sem nada, tolera erro de digitação (fuse.js). Filtros
 * de atributo/família que não acham nada caem para a busca só pelo texto (`relaxado`).
 */

export interface CatalogFilters {
    termo?: string | null
    atributos?: Record<string, string> | null
    familia?: string | null
}

export interface CatalogSearchResult {
    produtos: CatalogProduct[]
    /** Os filtros de atributo/família não acharam nada e a busca foi só pelo texto. */
    relaxado: boolean
}

const STOPWORDS = new Set(
    "a o as os um uma uns umas de da do das dos em na no nas nos para pra pro por com sem e ou que se so somente apenas tem temos tenho ter quero queria gostaria preciso precisa voce voces vcs vc me mim meu minha eu nos isso esse essa este esta aquele aquela tambem mais menos muito muita qual quais quanto quantos algum alguma algo coisa favor ai la aqui ja sim nao ok oi ola bom boa dia tarde noite tudo bem vende vendem vendo comprar compra ver saber sobre tipo".split(" "),
)

/** Plural → singular, sobre texto já sem acento ("batatas" → "batata", "paes" → "pao", "lancheS"). */
export function singular(word: string): string {
    if (word.length <= 3) return word
    if (word.endsWith("oes") || word.endsWith("aes")) return `${word.slice(0, -3)}ao`
    if (word.endsWith("ais")) return `${word.slice(0, -3)}al`
    if (word.endsWith("eis") && word.length > 4) return `${word.slice(0, -3)}el`
    if (/(?:r|z)es$/.test(word)) return word.slice(0, -2)
    if (word.endsWith("ns")) return `${word.slice(0, -2)}m`
    if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1)
    return word
}

/** Palavras úteis do texto: sem acento, minúsculas, sem palavras comuns e no singular. */
export function searchTokens(text: string): string[] {
    const words = normalizeSearch(text).split(/[^a-z0-9/]+/).filter(Boolean)
    const tokens = words.filter((word) => (word.length > 1 || /\d/.test(word)) && !STOPWORDS.has(word)).map(singular)
    return [...new Set(tokens)]
}

const productTokens = (value: string) => normalizeSearch(value).split(/[^a-z0-9/]+/).filter(Boolean).map(singular)

const tokenMatches = (wanted: string, have: string) => wanted === have || (wanted.length >= 3 && have.startsWith(wanted)) || (have.length >= 3 && wanted.startsWith(have))

const loose = (value: string, wanted: string) => {
    const a = normalizeSearch(value)
    const b = normalizeSearch(wanted)
    return a === b || a.includes(b) || b.includes(a)
}

function applyFilters(products: readonly CatalogProduct[], filters: CatalogFilters): CatalogProduct[] {
    return products.filter((product) => {
        if (filters.familia && !(product.familia && loose(product.familia, filters.familia))) return false
        for (const [label, wanted] of Object.entries(filters.atributos ?? {})) {
            if (!wanted) continue
            const entry = Object.entries(product.atributos).find(([key]) => normalizeSearch(key) === normalizeSearch(label))
            if (!entry || !loose(entry[1], wanted)) return false
        }
        return true
    })
}

/** Pontua o produto pelas palavras buscadas: nome vale 3, categoria/família 2, descrição/atributos 1. */
function scoreOf(product: CatalogProduct, tokens: readonly string[]): { score: number; matched: number } {
    const fields: Array<[string[], number]> = [
        [productTokens(product.nome), 3],
        [productTokens(`${product.categoria} ${product.familia ?? ""}`), 2],
        [productTokens(`${product.descricao} ${Object.values(product.atributos).join(" ")}`), 1],
    ]
    let score = 0
    let matched = 0
    for (const token of tokens) {
        const weight = Math.max(0, ...fields.map(([words, value]) => (words.some((word) => tokenMatches(token, word)) ? value : 0)))
        if (weight > 0) matched += 1
        score += weight
    }
    return { score, matched }
}

function rankByText(products: readonly CatalogProduct[], termo: string): CatalogProduct[] {
    const tokens = searchTokens(termo)
    if (tokens.length === 0) return []
    const ranked = products
        .map((product, index) => ({ product, index, ...scoreOf(product, tokens) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.matched - a.matched || b.score - a.score || a.index - b.index)
    if (ranked.length) return ranked.map((item) => item.product)
    // Nada por palavra: tolera erro de digitação ("batata fria", "quarterao").
    const fuse = new Fuse(products as CatalogProduct[], {
        keys: [
            { name: "nome", weight: 3 },
            { name: "categoria", weight: 1 },
            { name: "descricao", weight: 0.5 },
        ],
        threshold: 0.4,
        ignoreLocation: true,
        ignoreDiacritics: true,
    })
    return fuse.search(tokens.join(" ")).map((hit) => hit.item)
}

export function searchCatalog(products: readonly CatalogProduct[], filters: CatalogFilters, limit = 15): CatalogSearchResult {
    const hasFilters = Boolean(filters.familia) || Object.values(filters.atributos ?? {}).some(Boolean)
    const termo = filters.termo?.trim() ?? ""
    const filtered = applyFilters(products, filters)
    const found = termo ? rankByText(filtered, termo) : filtered
    if (found.length || !hasFilters || !termo) return { produtos: found.slice(0, limit), relaxado: false }
    const relaxed = rankByText(products, termo)
    return { produtos: relaxed.slice(0, limit), relaxado: relaxed.length > 0 }
}
