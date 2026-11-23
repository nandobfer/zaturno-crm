import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { BillingCheckoutIntent, type IBillingCheckoutIntent } from "@/lib/db/models/BillingCheckoutIntent"
import { BillingSubscription, type IBillingSubscription } from "@/lib/db/models/BillingSubscription"
import { loggerFor } from "@/lib/logger"
import type { PaymentGateway } from "@/lib/payments/gateway"
import { isGatewayError } from "@/lib/payments/errors"
import { requirePaymentGateway } from "@/lib/payments/resolve"
import type { BillingCycle } from "@/lib/payments/types"
import { getCompanyPlanContext } from "@/features/company-plan/services/company-plan-service"
import { publishCompanyBillingChanged } from "@/features/company-plan/services/plan-events"
import { MY_PLAN_PATH } from "@/features/company-plan/constants"
import { formatPlanPrice } from "@/features/plans/utils/format-price"
import { productTargetOf, type ProductRef, type ProductSlot } from "@/features/plans/utils/product-versions"
import { BILLING_ERROR_CODES, BILLING_MESSAGES } from "../constants"
import type { PlanCheckoutInput, SeatsCheckoutInput } from "../schemas"
import type { CheckoutReturnDto, CheckoutStartedDto } from "../types"
import { ensureCompanyCustomer, hasBillingData } from "./billing-data"
import { ensurePlanProduct } from "./product-sync"

/**
 * Checkout hospedado da assinatura do plano e dos blocos de vagas (ZC-23). Nunca ativa nada: quem ativa é o
 * webhook. Uma intenção pendente por empresa e tipo — o mesmo clique reaproveita a URL; um clique diferente exclui o
 * checkout antigo no gateway e cria outro. O preço vem da versão vigente do produto, conferida na hora (mudou desde a
 * escolha → 409 `PLAN_PRICE_CHANGED` com o preço novo, para a pessoa confirmar de novo).
 */

type Actor = { userId: string; authId: string }

const log = (companyId: string, userId: string) => loggerFor({ companyId, userId, module: "billing-checkout" })

function unavailable(): DomainError {
    return new DomainError(503, BILLING_MESSAGES.gatewayUnavailable, BILLING_ERROR_CODES.gatewayUnavailable)
}

/** Chama o gateway; qualquer falha dele vira a mensagem do checkout (o detalhe vai só para o log). */
async function viaGateway<T>(companyId: string, userId: string, label: string, fn: () => Promise<T>): Promise<T> {
    try {
        return await fn()
    } catch (error) {
        if (error instanceof DomainError) throw error
        log(companyId, userId).warn({ err: isGatewayError(error) ? error.describe() : error, etapa: label }, "[billing] Falha do gateway no checkout")
        throw unavailable()
    }
}

function priceChanged(precoCentavos: number, unidade: "plano" | "vaga"): DomainError {
    const texto = formatPlanPrice(precoCentavos / 100)
    return new DomainError(
        409,
        unidade === "vaga" ? `O preço da vaga adicional mudou para ${texto} por usuário/mês.` : `O preço deste plano mudou para ${texto}.`,
        BILLING_ERROR_CODES.priceChanged,
        { precoCentavos },
    )
}

/** Assinatura de plano em vigor (paga e ainda renovando). */
export async function activePlanSubscription(companyId: string): Promise<IBillingSubscription | null> {
    await dbConnect()
    return BillingSubscription.findOne({ companyId: new Types.ObjectId(companyId), tipo: "plano", vigente: true, estado: { $in: ["ativa", "em_retentativa"] } }).lean<IBillingSubscription>()
}

function returnUrls(origin: string, slug: string, intentId: string) {
    const url = `${origin}/${slug}${MY_PLAN_PATH}?pagamento=retorno&intencao=${intentId}`
    return { completionUrl: url, returnUrl: url }
}

interface StartInput {
    ctx: CompanyContext
    actor: Actor
    origin: string
    gateway: PaymentGateway
    modo: string
    tipo: "plano" | "vagas"
    planoId: string
    planoNome: string
    ciclo: BillingCycle
    quantidade: number
    ref: ProductRef
    substituiAssinaturaId: Types.ObjectId | null
}

async function startCheckout(input: StartInput): Promise<CheckoutStartedDto> {
    const { ctx, actor, gateway } = input
    const companyId = ctx.companyId
    const pending = await BillingCheckoutIntent.find({ companyId: new Types.ObjectId(companyId), tipo: input.tipo, estado: "pendente" }).lean<IBillingCheckoutIntent[]>()
    const same = pending.find(
        (intent) =>
            intent.planoId === input.planoId && intent.ciclo === input.ciclo && intent.versao === input.ref.versao && intent.quantidade === input.quantidade && intent.url && intent.modo === input.modo,
    )
    if (same?.url) return { url: same.url, intencaoId: String(same._id) }
    // Um clique diferente substitui o checkout pendente (o antigo deixa de aceitar pagamento).
    for (const old of pending) {
        if (old.checkoutId) await viaGateway(companyId, actor.userId, "excluir checkout pendente", () => gateway.deleteSubscriptionCheckout(old.checkoutId!))
        await BillingCheckoutIntent.updateOne({ _id: old._id }, { $set: { estado: "substituida" } })
    }

    const customerId = await viaGateway(companyId, actor.userId, "cliente", () => ensureCompanyCustomer(companyId, gateway, input.modo))
    const intent = await BillingCheckoutIntent.create({
        companyId: new Types.ObjectId(companyId),
        gateway: gateway.id,
        modo: input.modo,
        tipo: input.tipo,
        planoId: input.planoId,
        planoNome: input.planoNome,
        ciclo: input.ciclo,
        versao: input.ref.versao,
        quantidade: input.quantidade,
        precoCentavos: input.ref.precoCentavos,
        productId: input.ref.productId,
        customerId,
        estado: "criando",
        substituiAssinaturaId: input.substituiAssinaturaId,
        criadaPor: actor.userId,
    })
    const intentId = String(intent._id)
    // R2: o id da intenção entra no externalId — o gateway devolve o checkout existente para o mesmo externalId (mesmo
    // pago), e sem ele uma recontratação do mesmo plano e versão receberia o checkout antigo.
    const externalId =
        input.tipo === "plano" ? `zaturno-${companyId}-plano-${input.planoId}-${input.ciclo}-v${input.ref.versao}-${intentId}` : `zaturno-${companyId}-vagas-${intentId}`
    try {
        const checkout = await gateway.createSubscriptionCheckout({
            productId: input.ref.productId!,
            quantidade: input.quantidade,
            customerId,
            externalId,
            metadata: {
                tipo: input.tipo,
                companyId,
                planoId: input.planoId,
                planoNome: input.planoNome,
                cobranca: input.ciclo,
                versao: input.ref.versao,
                intencaoId: intentId,
                ...(input.tipo === "vagas" ? { vagas: input.quantidade } : {}),
            },
            ...returnUrls(input.origin, ctx.company.slug, intentId),
        })
        await BillingCheckoutIntent.updateOne({ _id: intent._id }, { $set: { estado: "pendente", checkoutId: checkout.checkoutId, url: checkout.url, externalId } })
        log(companyId, actor.userId).info({ tipo: input.tipo, planoId: input.planoId, ciclo: input.ciclo, quantidade: input.quantidade }, "[billing] Checkout criado")
        void publishCompanyBillingChanged(companyId)
        return { url: checkout.url, intencaoId: intentId }
    } catch (error) {
        // Sem registro órfão: a intenção que não virou checkout fica como falha (nunca conta nem aparece como pendente).
        await BillingCheckoutIntent.updateOne({ _id: intent._id }, { $set: { estado: "falha", externalId } })
        log(companyId, actor.userId).warn({ err: isGatewayError(error) ? error.describe() : error }, "[billing] Falha ao criar o checkout")
        throw unavailable()
    }
}

async function requireBillingData(companyId: string): Promise<void> {
    if (!(await hasBillingData(companyId))) throw new DomainError(409, BILLING_MESSAGES.billingDataRequired, BILLING_ERROR_CODES.billingDataRequired)
}

/** Assinar um plano pago (ou trocar de ciclo: a assinatura atual é agendada para cancelar depois do pagamento). */
export async function startPlanCheckout(ctx: CompanyContext, input: PlanCheckoutInput, actor: Actor, origin: string): Promise<CheckoutStartedDto> {
    const { gateway, settings } = await requirePaymentGateway()
    const { catalog, resolved } = await getCompanyPlanContext(ctx.companyId)
    const plan = catalog.planos.find((item) => item.id === input.planoId)
    const slot: ProductSlot = input.ciclo === "anual" ? "anual" : "mensal"
    if (!plan || !plan.ativo || !productTargetOf(plan, slot)) {
        throw new DomainError(400, "Este plano não está disponível para assinatura.", BILLING_ERROR_CODES.invalidPlan)
    }
    const current = await activePlanSubscription(ctx.companyId)
    if (current && current.ciclo === input.ciclo) {
        if (current.planoId === input.planoId) throw new DomainError(409, "A empresa já assina este plano.", BILLING_ERROR_CODES.planUnchanged)
        throw new DomainError(409, "A empresa já assina um plano neste ciclo: confirme a troca de plano.", BILLING_ERROR_CODES.changeRequired)
    }
    if (!current && resolved.plano?.id === input.planoId && resolved.cobranca === input.ciclo) {
        throw new DomainError(409, "Este já é o plano da empresa.", BILLING_ERROR_CODES.planUnchanged)
    }
    await requireBillingData(ctx.companyId)
    const ref = await ensurePlanProduct(gateway, settings.modo, plan.id, slot, actor)
    if (input.precoCentavos !== undefined && input.precoCentavos !== ref.precoCentavos) throw priceChanged(ref.precoCentavos, "plano")
    return startCheckout({
        ctx,
        actor,
        origin,
        gateway,
        modo: settings.modo,
        tipo: "plano",
        planoId: plan.id,
        planoNome: plan.nome,
        ciclo: input.ciclo,
        quantidade: 1,
        ref,
        substituiAssinaturaId: current?._id ?? null,
    })
}

/** Comprar um bloco de vagas (assinatura mensal própria, `quantity` = N), pelo preço da vaga do plano em vigor (D23). */
export async function startSeatsCheckout(ctx: CompanyContext, input: SeatsCheckoutInput, actor: Actor, origin: string): Promise<CheckoutStartedDto> {
    const { gateway, settings } = await requirePaymentGateway()
    const { catalog, resolved } = await getCompanyPlanContext(ctx.companyId)
    const plan = resolved.plano ? catalog.planos.find((item) => item.id === resolved.plano!.id) : undefined
    if (!plan || resolved.descontinuadoAte || !productTargetOf(plan, "vaga")) {
        throw new DomainError(409, "O plano em vigor não permite contratar vagas adicionais.", BILLING_ERROR_CODES.seatsUnavailable)
    }
    await requireBillingData(ctx.companyId)
    const ref = await ensurePlanProduct(gateway, settings.modo, plan.id, "vaga", actor)
    if (input.precoCentavos !== undefined && input.precoCentavos !== ref.precoCentavos) throw priceChanged(ref.precoCentavos, "vaga")
    return startCheckout({
        ctx,
        actor,
        origin,
        gateway,
        modo: settings.modo,
        tipo: "vagas",
        planoId: plan.id,
        planoNome: plan.nome,
        ciclo: "mensal",
        quantidade: input.quantidade,
        ref,
        substituiAssinaturaId: null,
    })
}

/**
 * Retorno do checkout: acompanha o estado real. Concluída (webhook recebido) → ativada; ainda pendente → consulta o
 * gateway: pago = em processamento (o webhook vai chegar), não pago = "Pagamento não concluído." com a mesma URL.
 */
export async function getCheckoutReturn(ctx: CompanyContext, intencaoId: string): Promise<CheckoutReturnDto> {
    if (!Types.ObjectId.isValid(intencaoId)) throw new DomainError(404, "Não encontrado")
    await dbConnect()
    const intent = await BillingCheckoutIntent.findOne({ _id: intencaoId, companyId: new Types.ObjectId(ctx.companyId) }).lean<IBillingCheckoutIntent>()
    if (!intent) throw new DomainError(404, "Não encontrado")
    if (intent.estado === "concluida") return { status: "ativada", tipo: intent.tipo, url: null }
    if (intent.estado !== "pendente" || !intent.checkoutId) return { status: "falha", tipo: intent.tipo, url: null }
    const sub = await BillingSubscription.findOne({ checkoutId: intent.checkoutId }).select("_id").lean()
    if (sub) return { status: "ativada", tipo: intent.tipo, url: null }
    try {
        const { gateway } = await requirePaymentGateway()
        const checkout = await gateway.getSubscriptionCheckout(intent.checkoutId)
        if (checkout?.status === "pago") return { status: "processando", tipo: intent.tipo, url: null }
        if (checkout?.status === "pendente") return { status: "nao_concluido", tipo: intent.tipo, url: intent.url }
        return { status: "nao_concluido", tipo: intent.tipo, url: null }
    } catch {
        // Sem como consultar agora: segue "em processamento" e a tela tenta de novo.
        return { status: "processando", tipo: intent.tipo, url: null }
    }
}
