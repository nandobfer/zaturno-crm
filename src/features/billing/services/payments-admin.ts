import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { BillingEvent, type IBillingEvent } from "@/lib/db/models/BillingEvent"
import { BillingGatewayState, gatewayStateId, type IBillingGatewayState } from "@/lib/db/models/BillingGatewayState"
import { Company } from "@/lib/db/models/Company"
import { appBaseUrl, isPublicHttpsUrl } from "@/lib/http/app-base-url"
import { loggerFor } from "@/lib/logger"
import { paymentsWebhookPath } from "@/lib/payments/paths"
import { buildGateway, DEFAULT_PAYMENT_GATEWAY, isPaymentsReady, loadPaymentsSettings, requiredKeyPermissions } from "@/lib/payments/resolve"
import type { GatewayProduct } from "@/lib/payments/types"
import { loadPlansWithProducts } from "@/features/plans/services/plans-service"
import { PRODUCT_SLOTS, productTargetOf } from "@/features/plans/utils/product-versions"
import type { BillingEventDto, PaymentsStatusDto, PlanProductsDto } from "../types"

/** Leituras da tela da integração Pagamentos e do bloco de produtos do card de Planos (ZC-23). */

export async function getPaymentsStatus(requestOrigin: string): Promise<PaymentsStatusDto> {
    const settings = await loadPaymentsSettings()
    const gateway = settings.gatewayId ?? DEFAULT_PAYMENT_GATEWAY
    const urlEsperada = `${appBaseUrl(requestOrigin)}${paymentsWebhookPath(gateway)}`
    await dbConnect()
    const state = await BillingGatewayState.findById(gatewayStateId(gateway, settings.modo)).lean<IBillingGatewayState>()
    return {
        gateway: settings.gatewayId,
        modo: settings.modo,
        disponivel: isPaymentsReady(settings, { requireWebhook: true }),
        chaveConfigurada: Boolean(settings.apiKey),
        chaveNoModoCerto: settings.keyMatchesMode,
        webhook: {
            registrado: Boolean(state?.webhookId && settings.webhookSecret),
            url: state?.webhookUrl ?? null,
            registradoEm: state?.registradoEm ? new Date(state.registradoEm).toISOString() : null,
            anteriorPendente: Boolean(state?.webhookAnteriorId),
        },
        urlEsperada,
        urlPublica: isPublicHttpsUrl(urlEsperada),
        recusas: { total: state?.recusas?.total ?? 0, ultimaEm: state?.recusas?.ultimaEm ? new Date(state.recusas.ultimaEm).toISOString() : null },
        permissoes: requiredKeyPermissions(gateway),
    }
}

export async function listBillingEvents(limit = 50): Promise<BillingEventDto[]> {
    await dbConnect()
    const rows = await BillingEvent.find({}).sort({ recebidoEm: -1 }).limit(Math.min(Math.max(limit, 1), 100)).select("-payload").lean<IBillingEvent[]>()
    const companyIds = [...new Set(rows.map((row) => (row.companyId ? String(row.companyId) : null)).filter((id): id is string => Boolean(id)))]
    const companies = companyIds.length
        ? await Company.find({ _id: { $in: companyIds.map((id) => new Types.ObjectId(id)) } }).select("nome").lean<{ _id: Types.ObjectId; nome: string }[]>()
        : []
    const names = new Map(companies.map((company) => [String(company._id), company.nome]))
    return rows.map((row) => ({
        id: String(row._id),
        eventId: row.eventId,
        evento: row.eventoBruto,
        tipo: row.tipo,
        modo: row.modo,
        resultado: row.resultado,
        motivo: row.motivo,
        empresa: row.companyId ? { id: String(row.companyId), nome: names.get(String(row.companyId)) ?? null } : null,
        recebidoEm: new Date(row.recebidoEm).toISOString(),
        tentativas: row.tentativas ?? 1,
    }))
}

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
