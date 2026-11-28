import { loggerFor } from "@/lib/logger"
import { buildGateway, DEFAULT_PAYMENT_GATEWAY, isPaymentsReady, loadPaymentsSettings } from "@/lib/payments/resolve"
import type { GatewayProduct } from "@/lib/payments/types"
import { loadPlansWithProducts } from "@/features/plans/services/plans-service"
import { PRODUCT_SLOTS, productTargetOf } from "@/features/plans/utils/product-versions"
import type { PlanProductsDto } from "../types"

/** Bloco de produtos do card de Planos (ZC-23); o estado e os eventos da integração Pagamentos são do módulo. */

// Falha da leitura do gateway fica guardada por pouco tempo: abrir a tela várias vezes não repete a chamada.
const PRODUCTS_FAILURE_TTL_MS = 30_000
let productsFailureAt = 0

/** Estado dos produtos por plano, ciclo e vaga no gateway e modo em uso (preço no gateway × preço no plano). */
export async function getPlanProductsStatus(now = Date.now()): Promise<PlanProductsDto> {
    const [settings, { catalog, payments }] = await Promise.all([loadPaymentsSettings(), loadPlansWithProducts()])
    const ready = isPaymentsReady(settings, { requireWebhook: false })
    let gatewayProducts: Map<string, GatewayProduct> | null = null
    let leituraGatewayFalhou = false
    if (ready && now - productsFailureAt > PRODUCTS_FAILURE_TTL_MS) {
        try {
            const list = await buildGateway(settings.gatewayId!, settings.apiKey!, settings.modo).listProducts()
            gatewayProducts = new Map(list.map((product) => [product.productId, product]))
        } catch (error) {
            productsFailureAt = now
            leituraGatewayFalhou = true
            loggerFor({ module: "billing-products" }).warn({ err: error instanceof Error ? error.message : error }, "[billing] Leitura dos produtos do gateway falhou")
        }
    } else if (ready) {
        leituraGatewayFalhou = true
    }
    const gatewayId = settings.gatewayId ?? DEFAULT_PAYMENT_GATEWAY
    return {
        disponivel: ready,
        modo: settings.gatewayId ? settings.modo : null,
        leituraGatewayFalhou,
        planos: catalog.planos.map((plan) => {
            const products = payments.get(plan.id)?.[gatewayId]?.[settings.modo]
            return {
                planoId: plan.id,
                planoNome: plan.nome,
                slots: PRODUCT_SLOTS.map((slot) => {
                    const target = productTargetOf(plan, slot)
                    const ref = products?.[slot] ?? null
                    return {
                        slot,
                        precoPlanoCentavos: target?.precoCentavos ?? 0,
                        ref: ref ? { productId: ref.productId, versao: ref.versao, estado: ref.estado, motivo: ref.motivo ?? null, precoCentavos: ref.precoCentavos } : null,
                        precoGatewayCentavos: ref?.productId && gatewayProducts ? (gatewayProducts.get(ref.productId)?.precoCentavos ?? null) : null,
                    }
                }),
            }
        }),
    }
}

/** Só para testes. */
export function resetProductsFailureCacheForTests(): void {
    productsFailureAt = 0
}
