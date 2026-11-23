import { Types } from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { BillingSubscription, type IBillingSubscription } from "@/lib/db/models/BillingSubscription"
import { loggerFor } from "@/lib/logger"
import { isGatewayError } from "@/lib/payments/errors"
import { requirePaymentGateway } from "@/lib/payments/resolve"
import { getCompanyPlanContext } from "@/features/company-plan/services/company-plan-service"
import { publishCompanyBillingChanged } from "@/features/company-plan/services/plan-events"
import { productTargetOf } from "@/features/plans/utils/product-versions"
import { AUDIT_SUBSCRIPTION_ENTITY, BILLING_ERROR_CODES } from "../constants"
import type { PlanChangeInput } from "../schemas"
import { activePlanSubscription } from "./checkout-service"
import { ensurePlanProduct } from "./product-sync"

/**
 * Troca no mesmo ciclo, cancelamento agendado (plano e blocos de vagas), desfazer e portal do cliente (ZC-23).
 *
 * O cancelamento nunca vai ao gateway na hora: a assinatura recebe `cancelamentoAgendadoPara = fim do período pago` e
 * a rotina `pagamentos` cancela no gateway 24 h antes da próxima cobrança (o gateway cancela na hora quando pedido
 * pela API). Até o envio, "Manter assinatura"/"Manter vagas" desfaz.
 */

type Actor = { userId: string; authId: string }

async function audit(companyId: string, actor: Actor, sub: Pick<IBillingSubscription, "_id" | "tipo" | "planoId" | "quantidade">, acao: "ATUALIZAR" | "AGENDAR_CANCELAMENTO" | "DESFAZER_CANCELAMENTO", depois: Record<string, unknown>) {
    await recordAudit({
        companyId,
        userId: actor.userId,
        authId: actor.authId,
        entidade: AUDIT_SUBSCRIPTION_ENTITY,
        entidadeId: String(sub._id),
        acao,
        depois: { tipo: sub.tipo, planoId: sub.planoId, quantidade: sub.quantidade, ...depois },
    })
}

function describe(error: unknown): string {
    return isGatewayError(error) ? error.describe() : error instanceof Error ? error.message : String(error)
}

async function loadOwned(ctx: CompanyContext, id: string): Promise<IBillingSubscription> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Assinatura não encontrada")
    await dbConnect()
    const sub = await BillingSubscription.findOne({ _id: id, companyId: new Types.ObjectId(ctx.companyId) }).lean<IBillingSubscription>()
    if (!sub) throw new DomainError(404, "Assinatura não encontrada")
    return sub
}

/** Troca entre planos pagos do mesmo ciclo: pendente até a próxima cobrança, sem cobrança proporcional (D13). */
export async function changeSubscriptionPlan(ctx: CompanyContext, input: PlanChangeInput, actor: Actor): Promise<void> {
    const { gateway, settings } = await requirePaymentGateway()
    const sub = await activePlanSubscription(ctx.companyId)
    if (!sub) throw new DomainError(409, "A empresa não tem assinatura ativa.", BILLING_ERROR_CODES.noSubscription)
    if (sub.cancelamentoAgendadoPara) throw new DomainError(409, "A assinatura está com o cancelamento agendado. Mantenha a assinatura antes de trocar de plano.", "CANCELLATION_SCHEDULED")
    const { catalog } = await getCompanyPlanContext(ctx.companyId)
    const plan = catalog.planos.find((item) => item.id === input.planoId)
    if (!plan || !plan.ativo || !productTargetOf(plan, sub.ciclo)) throw new DomainError(400, "Este plano não está disponível para assinatura.", BILLING_ERROR_CODES.invalidPlan)
    if (plan.id === sub.planoId && !sub.trocaPendente) throw new DomainError(409, "A empresa já assina este plano.", BILLING_ERROR_CODES.planUnchanged)
    const ref = await ensurePlanProduct(gateway, settings.modo, plan.id, sub.ciclo, actor)
    try {
        await gateway.changePlan(sub.subscriptionId, ref.productId!, 1)
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: actor.userId }).warn({ err: describe(error) }, "[billing] Troca de plano recusada pelo gateway")
        if (isGatewayError(error) && error.code === "rejected") {
            const minimo = /at least R\$ ?1/i.test(error.detalhe ?? "")
            throw new DomainError(400, minimo ? "O gateway recusou a troca: o novo plano precisa custar ao menos R$ 1,00." : "O gateway recusou a troca de plano.", BILLING_ERROR_CODES.gatewayRejected)
        }
        throw new DomainError(503, "Não foi possível pedir a troca agora. Tente novamente em instantes.", BILLING_ERROR_CODES.gatewayUnavailable)
    }
    const trocaPendente = { planoId: plan.id, planoNome: plan.nome, productId: ref.productId!, versao: ref.versao, valorCentavos: ref.precoCentavos, pedidaEm: new Date(), vigenteEm: sub.proximaCobranca ?? sub.periodoFim }
    await BillingSubscription.updateOne({ _id: sub._id }, { $set: { trocaPendente } })
    await audit(ctx.companyId, actor, sub, "ATUALIZAR", { trocaPendente: { de: sub.planoId, para: plan.id, vigenteEm: trocaPendente.vigenteEm } })
    void publishCompanyBillingChanged(ctx.companyId)
}

/** "Cancelar assinatura" (D11): plano e blocos de vagas agendados juntos para o fim do período pago. */
export async function scheduleSubscriptionCancel(ctx: CompanyContext, actor: Actor): Promise<void> {
    const sub = await activePlanSubscription(ctx.companyId)
    if (!sub) throw new DomainError(409, "A empresa não tem assinatura ativa.", BILLING_ERROR_CODES.noSubscription)
    const seats = await BillingSubscription.find({ companyId: sub.companyId, tipo: "vagas", estado: { $in: ["ativa", "em_retentativa"] }, cancelamentoAgendadoPara: null }).lean<IBillingSubscription[]>()
    await BillingSubscription.updateOne({ _id: sub._id, cancelamentoAgendadoPara: null }, { $set: { cancelamentoAgendadoPara: sub.periodoFim } })
    await audit(ctx.companyId, actor, sub, "AGENDAR_CANCELAMENTO", { cancelamentoAgendadoPara: sub.periodoFim })
    for (const block of seats) {
        // As vagas saem na mesma data do plano (nunca depois do período já pago do bloco).
        const para = block.periodoFim < sub.periodoFim ? block.periodoFim : sub.periodoFim
        await BillingSubscription.updateOne({ _id: block._id, cancelamentoAgendadoPara: null }, { $set: { cancelamentoAgendadoPara: para } })
        await audit(ctx.companyId, actor, block, "AGENDAR_CANCELAMENTO", { cancelamentoAgendadoPara: para, junto: "plano" })
    }
    void publishCompanyBillingChanged(ctx.companyId)
}

/** "Manter assinatura": desfaz o agendamento do plano e dos blocos ainda não enviados ao gateway. */
export async function undoSubscriptionCancel(ctx: CompanyContext, actor: Actor): Promise<void> {
    const sub = await activePlanSubscription(ctx.companyId)
    if (!sub || !sub.cancelamentoAgendadoPara) throw new DomainError(409, "Não há cancelamento agendado.", BILLING_ERROR_CODES.noSubscription)
    if (sub.enviadoAoGatewayEm) throw new DomainError(409, "O cancelamento já foi enviado ao gateway e não pode mais ser desfeito.", BILLING_ERROR_CODES.cancellationSent)
    const result = await BillingSubscription.updateOne({ _id: sub._id, enviadoAoGatewayEm: null }, { $set: { cancelamentoAgendadoPara: null } })
    if (result.modifiedCount === 0) throw new DomainError(409, "O cancelamento já foi enviado ao gateway e não pode mais ser desfeito.", BILLING_ERROR_CODES.cancellationSent)
    await audit(ctx.companyId, actor, sub, "DESFAZER_CANCELAMENTO", {})
    const seats = await BillingSubscription.find({ companyId: sub.companyId, tipo: "vagas", estado: { $in: ["ativa", "em_retentativa"] }, cancelamentoAgendadoPara: { $ne: null }, enviadoAoGatewayEm: null }).lean<IBillingSubscription[]>()
    for (const block of seats) {
        await BillingSubscription.updateOne({ _id: block._id, enviadoAoGatewayEm: null }, { $set: { cancelamentoAgendadoPara: null } })
        await audit(ctx.companyId, actor, block, "DESFAZER_CANCELAMENTO", { junto: "plano" })
    }
    void publishCompanyBillingChanged(ctx.companyId)
}

/** "Cancelar no fim do período" de um bloco de vagas (D7). */
export async function scheduleSeatsCancel(ctx: CompanyContext, id: string, actor: Actor): Promise<void> {
    const block = await loadOwned(ctx, id)
    if (block.tipo !== "vagas") throw new DomainError(404, "Assinatura não encontrada")
    if (block.estado !== "ativa" && block.estado !== "em_retentativa") throw new DomainError(409, "Este bloco de vagas já foi cancelado.", BILLING_ERROR_CODES.noSubscription)
    if (block.cancelamentoAgendadoPara) return
    await BillingSubscription.updateOne({ _id: block._id, cancelamentoAgendadoPara: null }, { $set: { cancelamentoAgendadoPara: block.periodoFim } })
    await audit(ctx.companyId, actor, block, "AGENDAR_CANCELAMENTO", { cancelamentoAgendadoPara: block.periodoFim })
    void publishCompanyBillingChanged(ctx.companyId)
}

/** "Manter vagas": desfaz até o envio ao gateway. */
export async function undoSeatsCancel(ctx: CompanyContext, id: string, actor: Actor): Promise<void> {
    const block = await loadOwned(ctx, id)
    if (block.tipo !== "vagas") throw new DomainError(404, "Assinatura não encontrada")
    if (!block.cancelamentoAgendadoPara) return
    const result = await BillingSubscription.updateOne({ _id: block._id, enviadoAoGatewayEm: null, estado: { $in: ["ativa", "em_retentativa"] } }, { $set: { cancelamentoAgendadoPara: null } })
    if (result.modifiedCount === 0) throw new DomainError(409, "O cancelamento já foi enviado ao gateway e não pode mais ser desfeito.", BILLING_ERROR_CODES.cancellationSent)
    await audit(ctx.companyId, actor, block, "DESFAZER_CANCELAMENTO", {})
    void publishCompanyBillingChanged(ctx.companyId)
}

/** "Gerenciar pagamento": link do portal do cliente, gerado na hora do clique (só para assinatura existente). */
export async function createPortalLink(ctx: CompanyContext, id: string): Promise<{ url: string }> {
    const sub = await loadOwned(ctx, id)
    if (sub.estado === "encerrada" || !sub.customerId || !sub.checkoutId) throw new DomainError(409, "Esta assinatura não tem mais portal de pagamento.", BILLING_ERROR_CODES.noSubscription)
    const { gateway } = await requirePaymentGateway()
    try {
        return await gateway.createPortalLink(sub.customerId, sub.checkoutId)
    } catch (error) {
        loggerFor({ companyId: ctx.companyId }).warn({ err: describe(error) }, "[billing] Falha ao gerar o link do portal")
        throw new DomainError(503, "Não foi possível abrir o portal de pagamento agora. Tente novamente em instantes.", BILLING_ERROR_CODES.gatewayUnavailable)
    }
}

