import { createHash } from "crypto"
import { z } from "zod"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { MAX_DIFFERENTIALS, MAX_FAQ } from "../constants"
import type { KnowledgeSuggestionType } from "@/lib/db/models/SalesAgentKnowledgeSuggestion"
import { isEmptyFieldValue, matchModelProducts, normalizeKnowledgeText } from "./utils"

/**
 * Etapa A (o que a IA leu) → etapa B (o que vira sugestão), SOMENTE servidor (sem banco). A IA só extrai o que está
 * no texto; quem decide o que é família nova, onde falta ficha, qual produto é de qual modelo e onde o
 * campo está vazio é o código. Nada aqui sobrescreve o que foi escrito à mão.
 */

/** Impressão digital de uma sugestão: tipo + partes normalizadas (a mesma sugestão de outro documento colide). */
export function suggestionFingerprint(tipo: string, ...parts: Array<string | null | undefined>): string {
    const raw = [tipo, ...parts.map((part) => normalizeKnowledgeText(part ?? ""))].join("|")
    return createHash("sha256").update(raw).digest("hex").slice(0, 40)
}

const text = (max: number) => z.string().trim().max(max * 2).transform((value) => value.slice(0, max)).catch("")
const list = <T extends z.ZodType>(item: T, max: number) => z.array(z.unknown()).catch([]).transform((items) => items.flatMap((value) => {
    const parsed = item.safeParse(value)
    return parsed.success ? [parsed.data as z.infer<T>] : []
}).slice(0, max))

/** Resposta da IA (tolerante: item inválido sai, o resto vale). */
export const extractionSchema = z.object({
    familias: list(z.object({ nome: text(60), trecho: text(300) }), 50),
    fichas: list(
        z.object({
            familia: text(60),
            paraQueServe: text(1000),
            quandoIndicar: text(1000),
            quandoNaoIndicar: text(1000),
            diferenciais: list(text(200), MAX_DIFFERENTIALS),
            faq: list(z.object({ pergunta: text(200), resposta: text(500) }), MAX_FAQ),
            trecho: text(300),
        }),
        50,
    ),
    modelos: list(z.object({ modelo: text(120), atributos: list(z.object({ atributo: text(60), valor: text(200) }), 20), trecho: text(300) }), 200),
    atributosNovos: list(z.object({ rotulo: text(60), tipo: z.enum(["lista", "texto"]).catch("texto"), opcoes: list(text(60), 50) }), 20),
})
export type Extraction = z.infer<typeof extractionSchema>

export const EXTRACTION_FORMAT = `{"familias":[{"nome":"...","trecho":"..."}],"fichas":[{"familia":"...","paraQueServe":"...","quandoIndicar":"...","quandoNaoIndicar":"...","diferenciais":["..."],"faq":[{"pergunta":"...","resposta":"..."}],"trecho":"..."}],"modelos":[{"modelo":"...","atributos":[{"atributo":"...","valor":"..."}],"trecho":"..."}],"atributosNovos":[{"rotulo":"...","tipo":"lista|texto","opcoes":["..."]}]}`

export function parseExtraction(raw: string): Extraction | null {
    const start = raw.indexOf("{")
    const end = raw.lastIndexOf("}")
    if (start < 0 || end <= start) return null
    try {
        const parsed = extractionSchema.safeParse(JSON.parse(raw.slice(start, end + 1)))
        return parsed.success ? parsed.data : null
    } catch {
        return null
    }
}

/** O que a etapa B precisa saber da empresa. */
export interface AnalysisContext {
    /** Atributo do tipo lista que define a família (sem ele, não há sugestão de família nem de ficha). */
    familyAttribute: CustomFieldDto | null
    /** Famílias que já têm ficha (ficha existente nunca é trocada). */
    familiesWithCard: ReadonlySet<string>
    /** Atributos do produto não internos. */
    attributes: readonly CustomFieldDto[]
    products: ReadonlyArray<{ id: string; nome: string; sku: string | null; campos: Record<string, unknown> }>
}

export interface SuggestionDraft {
    tipo: KnowledgeSuggestionType
    fingerprint: string
    familia: string | null
    productId: string | null
    atributoChave: string | null
    atributoRotulo: string | null
    dados: Record<string, unknown>
    valor: string | null
    trecho: string
}

/** Tipos de atributo que recebem valor sugerido (texto e listas). */
const VALUE_TYPES = new Set(["texto", "lista", "lista_multipla"])

/** Valor no formato do atributo: na lista, a opção existente com a mesma grafia normalizada vale. */
export function valueForAttribute(attribute: Pick<CustomFieldDto, "tipo" | "opcoes">, valor: string): string {
    if (attribute.tipo === "texto") return valor
    return attribute.opcoes.find((option) => normalizeKnowledgeText(option) === normalizeKnowledgeText(valor)) ?? valor
}

/**
 * Sugestões de uma janela já lida. Famílias: só as que não existem. Fichas: só famílias sem ficha
 * (existentes ou sugeridas agora). Valores: só produtos casados ao modelo e com o campo vazio;
 * atributo desconhecido vira "atributo novo" e os valores ficam esperando por ele.
 */
export function buildSuggestions(extraction: Extraction, ctx: AnalysisContext): { drafts: SuggestionDraft[]; modelProducts: Map<string, string[]> } {
    const drafts = new Map<string, SuggestionDraft>()
    const add = (draft: SuggestionDraft) => {
        if (!drafts.has(draft.fingerprint)) drafts.set(draft.fingerprint, draft)
    }
    const familyOptions = new Map((ctx.familyAttribute?.opcoes ?? []).map((option) => [normalizeKnowledgeText(option), option]))
    const newFamilies = new Map<string, string>()

    if (ctx.familyAttribute) {
        for (const family of extraction.familias) {
            const key = normalizeKnowledgeText(family.nome)
            if (key.length < 2 || familyOptions.has(key) || newFamilies.has(key)) continue
            newFamilies.set(key, family.nome)
            add({ tipo: "familia", fingerprint: suggestionFingerprint("familia", family.nome), familia: family.nome, productId: null, atributoChave: null, atributoRotulo: null, dados: {}, valor: null, trecho: family.trecho })
        }
        const withCard = new Set([...ctx.familiesWithCard].map(normalizeKnowledgeText))
        for (const card of extraction.fichas) {
            const key = normalizeKnowledgeText(card.familia)
            const familia = familyOptions.get(key) ?? newFamilies.get(key)
            if (!familia || withCard.has(key) || card.paraQueServe.length < 2) continue
            const dados = { paraQueServe: card.paraQueServe, quandoIndicar: card.quandoIndicar, quandoNaoIndicar: card.quandoNaoIndicar, diferenciais: card.diferenciais, faq: card.faq }
            add({ tipo: "ficha", fingerprint: suggestionFingerprint("ficha", familia), familia, productId: null, atributoChave: null, atributoRotulo: null, dados, valor: null, trecho: card.trecho })
        }
    }

    const attributesByLabel = new Map(ctx.attributes.map((attribute) => [normalizeKnowledgeText(attribute.rotulo), attribute]))
    const proposed = new Map(extraction.atributosNovos.map((attribute) => [normalizeKnowledgeText(attribute.rotulo), attribute]))
    const modelProducts = new Map<string, string[]>()

    for (const model of extraction.modelos) {
        const products = matchModelProducts(model.modelo, ctx.products)
        if (products.length === 0) continue
        modelProducts.set(model.modelo, products.map((product) => product.id))
        for (const { atributo, valor } of model.atributos) {
            const label = normalizeKnowledgeText(atributo)
            if (label.length < 2 || !valor) continue
            // A família vem do atributo da família, não de um atributo solto.
            if (ctx.familyAttribute && label === normalizeKnowledgeText(ctx.familyAttribute.rotulo)) continue
            const existing = attributesByLabel.get(label)
            if (existing && !VALUE_TYPES.has(existing.tipo)) continue
            if (!existing) {
                const spec = proposed.get(label) ?? { rotulo: atributo, tipo: "texto" as const, opcoes: [] }
                add({ tipo: "atributo", fingerprint: suggestionFingerprint("atributo", spec.rotulo), familia: null, productId: null, atributoChave: null, atributoRotulo: spec.rotulo, dados: { tipo: spec.tipo, opcoes: spec.opcoes }, valor: null, trecho: model.trecho })
            }
            const rotulo = existing?.rotulo ?? proposed.get(label)?.rotulo ?? atributo
            const value = existing ? valueForAttribute(existing, valor) : valor
            for (const product of products) {
                if (existing && !isEmptyFieldValue(product.campos[existing.chave])) continue
                add({
                    tipo: "valor",
                    fingerprint: suggestionFingerprint("valor", product.id, existing?.chave ?? rotulo, value),
                    familia: null,
                    productId: product.id,
                    atributoChave: existing?.chave ?? null,
                    atributoRotulo: rotulo,
                    dados: {},
                    valor: value,
                    trecho: model.trecho,
                })
            }
        }
    }
    return { drafts: [...drafts.values()], modelProducts }
}
