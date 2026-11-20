import type { CompanyContext } from "@/lib/auth/context"
import { purchaseHistoryStatus, purchaseTotals } from "@/features/purchase-history/services/purchase-history-service"
import type { AudiencePreviewInput } from "../schemas"
import type { StockDemandDto } from "../types"
import { campaignProductIds, computeAudience } from "./audience-service"

/**
 * Demanda prevista da Cobertura do estoque (issue #125): por produto da campanha, o total comprado nos
 * últimos 12 meses por TODO o segmento (quem bate filiais, lista e filtros, inclusive quem fica fora do
 * envio), contando só as compras feitas nas filiais do segmento, já com o escopo de filial do usuário.
 * A meta de conversão e a situação (Cobre, Parcial, Não cobre) são aplicadas na tela por
 * `stock-coverage.ts`. Nunca bloqueia o envio.
 */
export async function campaignStockDemand(ctx: CompanyContext, input: AudiencePreviewInput): Promise<StockDemandDto> {
    const { campanha, ...segment } = input
    const [productIds, audience] = await Promise.all([campaignProductIds(ctx, campanha), computeAudience(ctx, segment, campanha)])
    const status = purchaseHistoryStatus(audience.historico)
    const empty = (): StockDemandDto => ({ ...status, produtos: productIds.map((productId) => ({ productId, total12m: null })) })
    if (!audience.historico.disponivel) return empty()
    if (!productIds.length || !audience.noSegmento.length) return empty()

    const totals = await purchaseTotals({
        companyId: ctx.companyId,
        context: audience.historico.context,
        productIds,
        filialIds: audience.segmento.filiais === "todas" ? null : audience.segmento.filiais,
        meses: 12,
    })
    const sums = new Map<string, number>()
    for (const client of audience.noSegmento) {
        for (const [productId, quantidade] of totals.porCliente.get(client.id) ?? []) sums.set(productId, (sums.get(productId) ?? 0) + quantidade)
    }
    return {
        ...status,
        produtos: productIds.map((productId) => {
            const total = sums.get(productId) ?? 0
            return { productId, total12m: total > 0 ? total : null }
        }),
    }
}
