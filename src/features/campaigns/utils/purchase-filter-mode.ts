import type { SegmentInput } from "../schemas"

/**
 * Qual filtro de compra o segmento mostra (aicontext/modules/campaigns.md, "Filtros de compra"):
 * - histórico de compras configurado em Fontes de dados → "Compra de produtos" (issue #125);
 * - sem histórico → "Comprou o produto" do Agente Classificador (compras guardadas pela conversão).
 * Filtro já gravado continua visível para editar ou remover, mesmo que a empresa mude depois.
 */

export type PurchaseFilterKind = "compraProdutos" | "produtosComprados"

export function purchaseFilterKinds(historicoConfigurado: boolean, filtros: Pick<SegmentInput["filtros"], "compraProdutos" | "produtosComprados">): PurchaseFilterKind[] {
    const kinds: PurchaseFilterKind[] = []
    if (historicoConfigurado || filtros.compraProdutos?.length) kinds.push("compraProdutos")
    if (!historicoConfigurado || filtros.produtosComprados?.productIds.length) kinds.push("produtosComprados")
    return kinds
}
