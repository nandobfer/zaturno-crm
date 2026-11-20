/**
 * Filtro de público "Compra de produtos" (issue #125) — módulo PURO. Várias regras, TODAS valem (E).
 * Cada regra: Comprou ou Não comprou, os produtos (qualquer um deles) ou o atalho dinâmico
 * "Produtos da campanha" ou as categorias do cadastro de produtos (#197: vale qualquer produto da
 * categoria), o período (3, 6, 12 ou 24 meses) e, só em Comprou, a quantidade mínima — que ALGUM produto
 * precisa atingir sozinho, ou, em categorias, a SOMA da categoria. "Não comprou" inclui quem não tem histórico.
 */

export const PURCHASE_RULE_TYPES = ["comprou", "nao_comprou"] as const
export type PurchaseRuleType = (typeof PURCHASE_RULE_TYPES)[number]

export const PURCHASE_RULE_PERIODS = [3, 6, 12, 24] as const
export type PurchaseRulePeriod = (typeof PURCHASE_RULE_PERIODS)[number]

export const PURCHASE_RULES_MAX = 5
export const PURCHASE_RULE_PRODUCTS_MAX = 50
export const PURCHASE_RULE_CATEGORIES_MAX = 20

export const PURCHASE_RULE_TYPE_LABEL: Record<PurchaseRuleType, string> = { comprou: "Comprou", nao_comprou: "Não comprou" }

/** Regra como o segmento guarda: produtos escolhidos, o atalho "Produtos da campanha" ou categorias. */
export interface PurchaseRule {
    tipo: PurchaseRuleType
    produtos: { atalho: "campanha" } | { productIds: string[] } | { categorias: string[] }
    periodoMeses: PurchaseRulePeriod
    quantidadeMinima?: number | null
}

/** Regra com os produtos já resolvidos (o atalho vira os produtos atuais da campanha). */
export interface ResolvedPurchaseRule {
    tipo: PurchaseRuleType
    productIds: string[]
    periodoMeses: PurchaseRulePeriod
    quantidadeMinima: number | null
    /** Regra por categoria: a quantidade mínima vale para a soma dos produtos (`false` = algum produto sozinho). */
    soma?: boolean
}

/** Total comprado pelo cliente por período e produto: `{ 12: { productId: quantidade } }`. */
export type ClientPurchases = Partial<Record<PurchaseRulePeriod, Record<string, number>>>

export const isCampaignShortcut = (produtos: PurchaseRule["produtos"]): produtos is { atalho: "campanha" } => "atalho" in produtos
export const isCategoryRule = (produtos: PurchaseRule["produtos"]): produtos is { categorias: string[] } => "categorias" in produtos

/** Categorias citadas pelas regras (o serviço resolve os produtos de cada uma). */
export const ruleCategories = (rules: readonly PurchaseRule[]): string[] => [...new Set(rules.flatMap((rule) => (isCategoryRule(rule.produtos) ? rule.produtos.categorias : [])))]

/**
 * Produtos de cada regra: o atalho vira os produtos atuais da campanha e as categorias, os produtos da
 * empresa nelas (`produtosCategoria`: categoria → ids; categoria sem produto = nenhum produto).
 */
export function resolvePurchaseRules(rules: readonly PurchaseRule[], produtosCampanha: readonly string[], produtosCategoria: ReadonlyMap<string, readonly string[]> = new Map()): ResolvedPurchaseRule[] {
    return rules.map((rule) => {
        const categoria = isCategoryRule(rule.produtos)
        const productIds = isCampaignShortcut(rule.produtos)
            ? [...produtosCampanha]
            : isCategoryRule(rule.produtos)
              ? [...new Set(rule.produtos.categorias.flatMap((name) => produtosCategoria.get(name) ?? []))]
              : rule.produtos.productIds
        return {
            tipo: rule.tipo,
            productIds,
            periodoMeses: rule.periodoMeses,
            quantidadeMinima: rule.tipo === "comprou" && rule.quantidadeMinima ? rule.quantidadeMinima : null,
            ...(categoria ? { soma: true } : {}),
        }
    })
}

export function matchesPurchaseRule(compras: ClientPurchases | undefined, rule: ResolvedPurchaseRule): boolean {
    const totals = compras?.[rule.periodoMeses] ?? {}
    const quantity = (productId: string) => totals[productId] ?? 0
    if (rule.tipo === "nao_comprou") return !rule.productIds.some((productId) => quantity(productId) > 0)
    if (rule.soma) {
        const total = rule.productIds.reduce((sum, productId) => sum + quantity(productId), 0)
        return rule.quantidadeMinima ? total >= rule.quantidadeMinima : total > 0
    }
    return rule.productIds.some((productId) => (rule.quantidadeMinima ? quantity(productId) >= rule.quantidadeMinima : quantity(productId) > 0))
}

export function matchesPurchaseRules(compras: ClientPurchases | undefined, rules: readonly ResolvedPurchaseRule[]): boolean {
    return rules.every((rule) => matchesPurchaseRule(compras, rule))
}

/** Períodos distintos usados pelas regras (uma leitura do histórico por período). */
export function rulePeriods(rules: readonly Pick<ResolvedPurchaseRule, "periodoMeses">[]): PurchaseRulePeriod[] {
    return [...new Set(rules.map((rule) => rule.periodoMeses))].sort((a, b) => a - b)
}
