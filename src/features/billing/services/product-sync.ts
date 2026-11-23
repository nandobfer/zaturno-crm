import { DomainError } from "@/lib/auth/company-route"
import { recordAudit } from "@/lib/audit/record"
import { dbConnect } from "@/lib/db"
import { BillingSubscription } from "@/lib/db/models/BillingSubscription"
import { PlatformPlans, PLATFORM_PLANS_ID } from "@/lib/db/models/PlatformPlans"
import { loggerFor } from "@/lib/logger"
import type { PaymentGateway } from "@/lib/payments/gateway"
import { isGatewayError } from "@/lib/payments/errors"
import { requirePaymentGateway } from "@/lib/payments/resolve"
import type { GatewayMode } from "@/lib/payments/types"
import { loadPlansWithProducts } from "@/features/plans/services/plans-service"
import type { PlanDto } from "@/features/plans/types"
import { PRODUCT_SLOTS, reconcileModeProducts, type ModeProducts, type PlanPayments, type ProductRef, type ProductSlot } from "@/features/plans/utils/product-versions"
import { BILLING_ERROR_CODES, BILLING_MESSAGES } from "../constants"

/**
 * Sincronização dos produtos versionados dos planos com o gateway (ZC-23). Cria no gateway as versões
 * `pendente`/`falha` do gateway e modo em uso (idempotente pelo `externalId`), e só depois arquiva as versões
 * anteriores — que nunca saem do histórico; quem já assina continua nelas (o gateway não cancela assinatura de
 * produto arquivado). Uma troca de plano pendente que aponta para a versão a arquivar é refeita com a nova antes.
 *
 * Grava só `planos.$[p].pagamentos.<gateway>.<modo>` (com `produtosVersao`), sem mexer na `version` do editor.
 */

type Actor = { userId: string; authId?: string }

export interface SyncSummary {
    criados: number
    arquivados: number
    falhas: { planoId: string; slot: ProductSlot; motivo: string }[]
}

const log = () => loggerFor({ module: "billing-products" })

function describe(error: unknown): string {
    if (isGatewayError(error)) return error.describe()
    return error instanceof Error ? error.message : String(error)
}

async function syncSlot(gateway: PaymentGateway, ref: ProductRef, now: Date): Promise<ProductRef> {
    if (ref.estado === "sincronizado" && ref.productId) return ref
    try {
        const product = await gateway.ensureProduct({ externalId: ref.externalId, nome: ref.nome, descricao: ref.descricao, precoCentavos: ref.precoCentavos, ciclo: ref.ciclo })
        return { ...ref, productId: product.productId, estado: "sincronizado", motivo: null, criadoEm: ref.criadoEm || now.toISOString() }
    } catch (error) {
        return { ...ref, estado: "falha", motivo: describe(error) }
    }
}

/** Troca pendente que aponta para `oldProductId` passa para o produto novo (antes de arquivar o antigo). */
async function moveFutureChanges(gateway: PaymentGateway, modo: GatewayMode, oldProductId: string, next: ProductRef | null): Promise<boolean> {
    await dbConnect()
    const pending = await BillingSubscription.find({ gateway: gateway.id, modo, "trocaPendente.productId": oldProductId, estado: { $in: ["ativa", "em_retentativa"] } }).lean()
    if (pending.length === 0) return true
    if (!next?.productId) return false
    for (const sub of pending) {
        try {
            await gateway.changePlan(sub.subscriptionId, next.productId, sub.quantidade)
            await BillingSubscription.updateOne(
                { _id: sub._id },
                { $set: { "trocaPendente.productId": next.productId, "trocaPendente.versao": next.versao, "trocaPendente.valorCentavos": next.precoCentavos * sub.quantidade } },
            )
        } catch (error) {
            log().warn({ companyId: String(sub.companyId), err: describe(error) }, "[billing] Falha ao refazer a troca pendente com o produto novo")
            return false
        }
    }
    return true
}

async function syncPlan(gateway: PaymentGateway, modo: GatewayMode, plan: PlanDto, current: ModeProducts | undefined, actor: Actor, summary: SyncSummary): Promise<ModeProducts> {
    const now = new Date()
    const products = reconcileModeProducts(plan, current, now)
    for (const slot of PRODUCT_SLOTS) {
        const ref = products[slot]
        if (!ref || (ref.estado === "sincronizado" && ref.productId)) continue
        const synced = await syncSlot(gateway, ref, now)
        products[slot] = synced
        if (synced.estado === "sincronizado") {
            summary.criados++
            await recordAudit({
                userId: actor.userId,
                authId: actor.authId,
                entidade: "PlanosPlataforma",
                entidadeId: PLATFORM_PLANS_ID,
                acao: "CRIAR",
                depois: { produto: { planoId: plan.id, slot, versao: synced.versao, externalId: synced.externalId, precoCentavos: synced.precoCentavos, modo } },
            })
        } else {
            summary.falhas.push({ planoId: plan.id, slot, motivo: synced.motivo ?? "Falha ao criar o produto" })
        }
    }
    // Arquiva as versões anteriores já criadas no gateway (o histórico continua guardando todas).
    for (let i = 0; i < products.historico.length; i++) {
        const old = products.historico[i]
        if (!old.productId || old.arquivadoEm) continue
        const slot = (PRODUCT_SLOTS.find((item) => old.externalId.includes(`-${item}-v`)) ?? "mensal") as ProductSlot
        const next = products[slot]
        if (next && next.estado !== "sincronizado") continue
        if (!(await moveFutureChanges(gateway, modo, old.productId, next))) continue
        try {
            await gateway.archiveProduct(old.productId)
            products.historico[i] = { ...old, arquivadoEm: now.toISOString() }
            summary.arquivados++
            await recordAudit({
                userId: actor.userId,
                authId: actor.authId,
                entidade: "PlanosPlataforma",
                entidadeId: PLATFORM_PLANS_ID,
                acao: "ARQUIVAR",
                depois: { produto: { planoId: plan.id, slot, versao: old.versao, externalId: old.externalId, modo } },
            })
        } catch (error) {
            log().warn({ err: describe(error), planoId: plan.id }, "[billing] Falha ao arquivar a versão anterior do produto")
        }
    }
    return products
}

async function persist(
    planoId: string,
    current: PlanPayments | undefined,
    gatewayId: string,
    modo: string,
    products: ModeProducts,
    produtosVersao: number,
): Promise<boolean> {
    await dbConnect()
    // O objeto inteiro do plano (o campo pode estar nulo em documentos antigos, e `$set` aninhado em nulo falha).
    const next: PlanPayments = { ...(current ?? {}), [gatewayId]: { ...(current?.[gatewayId] ?? {}), [modo]: products } }
    const result = await PlatformPlans.updateOne(
        { _id: PLATFORM_PLANS_ID, produtosVersao: produtosVersao === 0 ? { $in: [0, null] } : produtosVersao },
        { $set: { "planos.$[p].pagamentos": next }, $inc: { produtosVersao: 1 } },
        { arrayFilters: [{ "p.id": planoId }] },
    )
    return result.modifiedCount > 0
}

/** Sincroniza os planos (todos ou um só). Planos com preço 0 não têm produto de plano. */
export async function syncPlanProducts(actor: Actor, options: { planoId?: string } = {}): Promise<SyncSummary> {
    const { gateway, settings } = await requirePaymentGateway({ requireWebhook: false })
    const summary: SyncSummary = { criados: 0, arquivados: 0, falhas: [] }
    const { catalog } = await loadPlansWithProducts()
    const targets = catalog.planos.filter((plan) => !options.planoId || plan.id === options.planoId)
    for (const target of targets) {
        // Releitura a cada plano: outra gravação (editor ou sincronização) pode ter mudado o documento.
        for (let attempt = 0; attempt < 3; attempt++) {
            const fresh = await loadPlansWithProducts()
            const plan = fresh.catalog.planos.find((item) => item.id === target.id)
            if (!plan) break
            const products = await syncPlan(gateway, settings.modo, plan, fresh.payments.get(plan.id)?.[gateway.id]?.[settings.modo], actor, summary)
            if (await persist(plan.id, fresh.payments.get(plan.id), gateway.id, settings.modo, products, fresh.produtosVersao)) break
        }
    }
    log().info({ by: actor.userId, criados: summary.criados, arquivados: summary.arquivados, falhas: summary.falhas.length }, "[billing] Produtos sincronizados")
    return summary
}

/**
 * Produto da versão vigente do plano para o ciclo (checkout e troca), sincronizado sob demanda. Falha do gateway
 * vira 503 com a mensagem do checkout; plano sem preço no ciclo vira 400.
 */
export async function ensurePlanProduct(gateway: PaymentGateway, modo: GatewayMode, planoId: string, slot: ProductSlot, actor: Actor): Promise<ProductRef> {
    const summary: SyncSummary = { criados: 0, arquivados: 0, falhas: [] }
    for (let attempt = 0; attempt < 3; attempt++) {
        const fresh = await loadPlansWithProducts()
        const plan = fresh.catalog.planos.find((item) => item.id === planoId)
        if (!plan) throw new DomainError(400, "Este plano não está disponível.", BILLING_ERROR_CODES.invalidPlan)
        const current = fresh.payments.get(plan.id)?.[gateway.id]?.[modo]
        const ready = current?.[slot]
        const reconciled = reconcileModeProducts(plan, current, new Date())
        if (ready && ready.estado === "sincronizado" && ready.productId && reconciled[slot]?.externalId === ready.externalId) return ready
        const products = await syncPlan(gateway, modo, plan, current, actor, summary)
        const ref = products[slot]
        if (!ref) throw new DomainError(400, "Este plano não tem preço neste ciclo.", BILLING_ERROR_CODES.invalidPlan)
        const saved = await persist(plan.id, fresh.payments.get(plan.id), gateway.id, modo, products, fresh.produtosVersao)
        if (ref.estado !== "sincronizado" || !ref.productId) {
            throw new DomainError(503, BILLING_MESSAGES.gatewayUnavailable, BILLING_ERROR_CODES.gatewayUnavailable)
        }
        if (saved) return ref
    }
    throw new DomainError(503, BILLING_MESSAGES.gatewayUnavailable, BILLING_ERROR_CODES.gatewayUnavailable)
}

