import { INDICATION_REASONS, type IndicationReason, type RepurchaseStatus } from "../constants"
import { isDue } from "./scoring"

/**
 * Indicação na campanha (PURO). Um cliente é indicado pelo PRIMEIRO motivo em que se encaixa, sobre os
 * produtos da oferta ou os produtos avulsos da campanha:
 * 1. Recompra do produto — comprou um produto da campanha e está no Momento de recompra ou Atrasado;
 * 2. Compra a família — comprou outro produto da mesma família e está no Momento de recompra ou Atrasado;
 * 3. Afinidade — não compra a família, mas comprou um produto com par ATIVO com um produto da campanha.
 * Compra fora do catálogo nunca indica (só entram `productId` do catálogo).
 */

export interface IndicationContext {
    /** Produtos da campanha com a família (atributo Família do Agente Vendedor ou a categoria). */
    produtos: ReadonlyArray<{ id: string; familia: string | null }>
    /** Pares ativos válidos (produtos ativos): produto → produtos afins. */
    afins: ReadonlyMap<string, ReadonlySet<string>>
    /** Família de um produto do catálogo (`null` sem família nem categoria). */
    familyOf: (productId: string) => string | null
}

export interface IndicationClient {
    /** Produtos do catálogo que o cliente já comprou (todo o histórico guardado). */
    produtos: ReadonlySet<string>
    recompra: RepurchaseStatus | null
}

export function indicationReason(client: IndicationClient, context: IndicationContext): IndicationReason | null {
    if (context.produtos.length === 0 || client.produtos.size === 0) return null
    const due = isDue(client.recompra)
    const bought = [...client.produtos]
    const buysFamily = (product: { id: string; familia: string | null }, exceptSelf: boolean) =>
        Boolean(product.familia) && bought.some((id) => (!exceptSelf || id !== product.id) && context.familyOf(id) === product.familia)
    if (due && context.produtos.some((product) => client.produtos.has(product.id))) return "recompra_produto"
    if (due && context.produtos.some((product) => buysFamily(product, true))) return "compra_familia"
    for (const product of context.produtos) {
        if (client.produtos.has(product.id) || buysFamily(product, false)) continue
        const pairs = context.afins.get(product.id)
        if (pairs && bought.some((id) => pairs.has(id))) return "afinidade"
    }
    return null
}

/** Ordem da lista de indicados: motivo (na ordem da tabela) e, dentro dele, a nota da maior para a menor. */
export function compareIndicated(a: { motivo: IndicationReason; nota: number | null }, b: { motivo: IndicationReason; nota: number | null }): number {
    const byReason = INDICATION_REASONS.indexOf(a.motivo) - INDICATION_REASONS.indexOf(b.motivo)
    return byReason !== 0 ? byReason : (b.nota ?? -1) - (a.nota ?? -1)
}

/** Mapa produto → afins a partir dos pares ativos (o par vale nos dois sentidos). */
export function affinityMap(pairs: ReadonlyArray<{ produtoA: string; produtoB: string }>): Map<string, Set<string>> {
    const map = new Map<string, Set<string>>()
    const add = (from: string, to: string) => map.set(from, (map.get(from) ?? new Set()).add(to))
    for (const pair of pairs) {
        add(pair.produtoA, pair.produtoB)
        add(pair.produtoB, pair.produtoA)
    }
    return map
}
