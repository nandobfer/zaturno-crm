import { Types } from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { dbConnect } from "@/lib/db"
import { BillingCheckoutIntent, type IBillingCheckoutIntent } from "@/lib/db/models/BillingCheckoutIntent"
import { BillingPayment } from "@/lib/db/models/BillingPayment"
import { BillingSubscription, type IBillingSubscription } from "@/lib/db/models/BillingSubscription"
import { Company } from "@/lib/db/models/Company"
import { loggerFor } from "@/lib/logger"
import type { PaymentGateway } from "@/lib/payments/gateway"
import { resolvePeriod } from "@/lib/payments/period"
import type { BillingCycle, CancelCause, NormalizedEvent } from "@/lib/payments/types"
import { publishCompanyBillingChanged } from "@/features/company-plan/services/plan-events"
import { notifyTotalChanged } from "@/features/company-plan/services/plan-limits"
import { AUDIT_SUBSCRIPTION_ENTITY } from "../constants"
import { applySubscribedPlan, endSubscribedPlan, SYSTEM_ACTOR } from "./apply-plan"

/**
 * Efeito de um evento normalizado do gateway (ZC-23). Um serviço só, usado pelo webhook e pelo "Reprocessar".
 *
 * - O plano só é ativado aqui (o retorno do navegador nunca libera nada).
 * - A ordem dos eventos não é garantida: o efeito usa o status do payload e nunca regride um estado mais novo
 *   (`cancelada`/`encerrada` são terminais; evento mais velho que o último aplicado não muda nada, exceto o
 *   cancelamento, que sempre vence).
 * - O reenvio manual chega com `id` novo: a contratação de uma assinatura já registrada não reaplica o plano e o
 *   pagamento é único por `paymentId`.
 * - O vínculo com a empresa vem da intenção local (pelo checkout) e, sem ela, do `metadata.companyId`.
 */

export interface ProcessContext {
    gatewayId: string
    modo: string
    /** Gateway sob demanda (só o "cancelamento prevalece" chama o gateway). */
    gateway: () => Promise<PaymentGateway>
    now?: Date
}

export interface ProcessResult {
    resultado: "processado" | "ignorado"
    motivo: string | null
    companyId: string | null
}

type SubDoc = IBillingSubscription

const ignored = (motivo: string, companyId: string | null = null): ProcessResult => ({ resultado: "ignorado", motivo, companyId })
const done = (motivo: string | null, companyId: string): ProcessResult => ({ resultado: "processado", motivo, companyId })

/** Corte imediato: reembolso, contestação, retentativas esgotadas e outra causa sem "fim do ciclo". */
export function cutsImmediately(causa: CancelCause | null, cancelaNoFimDoCiclo: boolean): boolean {
    if (causa === "reembolso" || causa === "contestacao" || causa === "retentativas_esgotadas") return true
    if (causa === "outro") return !cancelaNoFimDoCiclo
    return false
}

const str = (value: unknown) => (typeof value === "string" && value ? value : null)
const int = (value: unknown) => {
    const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN
    return Number.isFinite(n) ? n : null
}

async function findIntent(event: NormalizedEvent): Promise<IBillingCheckoutIntent | null> {
    if (event.checkoutId) {
        const byCheckout = await BillingCheckoutIntent.findOne({ checkoutId: event.checkoutId }).lean<IBillingCheckoutIntent>()
        if (byCheckout) return byCheckout
    }
    const intentId = str(event.metadata?.intencaoId)
    if (intentId && Types.ObjectId.isValid(intentId)) return BillingCheckoutIntent.findById(intentId).lean<IBillingCheckoutIntent>()
    return null
}

interface Origin {
    companyId: string
    tipo: "plano" | "vagas"
    planoId: string
    planoNome: string
    ciclo: BillingCycle
    versao: number
    quantidade: number
    productId: string | null
    intencaoId: Types.ObjectId | null
    substituiAssinaturaId: Types.ObjectId | null
}

function originOf(event: NormalizedEvent, intent: IBillingCheckoutIntent | null, companyId: string): Origin | null {
    if (intent) {
        return {
            companyId,
            tipo: intent.tipo,
            planoId: intent.planoId,
            planoNome: intent.planoNome,
            ciclo: intent.ciclo,
            versao: intent.versao,
            quantidade: event.quantidade ?? intent.quantidade,
            productId: intent.productId,
            intencaoId: intent._id,
            substituiAssinaturaId: intent.substituiAssinaturaId,
        }
    }
    const meta = event.metadata ?? {}
    const tipo = event.negocio
    const planoId = str(meta.planoId)
    const ciclo = meta.cobranca === "anual" ? "anual" : meta.cobranca === "mensal" ? "mensal" : event.ciclo
    if (!tipo || !planoId || !ciclo) return null
    return {
        companyId,
        tipo,
        planoId,
        planoNome: str(meta.planoNome) ?? planoId,
        ciclo,
        versao: int(meta.versao) ?? 1,
        quantidade: event.quantidade ?? int(meta.vagas) ?? 1,
        productId: null,
        intencaoId: null,
        substituiAssinaturaId: null,
    }
}

function periodOf(event: NormalizedEvent, anchor: Date, ciclo: BillingCycle, now: Date) {
    return resolvePeriod({ anchor, ciclo, at: event.pagamento?.pagoEm ?? event.ocorridoEm ?? now, inicio: event.periodoInicio, fim: event.periodoFim })
}

async function audit(companyId: string, sub: Pick<SubDoc, "_id" | "tipo" | "planoId" | "quantidade">, acao: "CRIAR" | "ATUALIZAR" | "CANCELAR" | "AGENDAR_CANCELAMENTO", depois: Record<string, unknown>) {
    await recordAudit({
        companyId,
        ...SYSTEM_ACTOR,
        entidade: AUDIT_SUBSCRIPTION_ENTITY,
        entidadeId: String(sub._id),
        acao,
        depois: { tipo: sub.tipo, planoId: sub.planoId, quantidade: sub.quantidade, ...depois },
    })
}

async function recordPayment(event: NormalizedEvent, sub: Pick<SubDoc, "_id" | "companyId">, gatewayId: string): Promise<boolean> {
    if (!event.pagamento?.aprovado) return false
    try {
        await BillingPayment.create({
            companyId: sub.companyId,
            gateway: gatewayId,
            subscriptionLocalId: sub._id,
            paymentId: event.pagamento.paymentId,
            valorCentavos: event.pagamento.valorCentavos,
            pagoEm: event.pagamento.pagoEm,
            eventId: event.eventId,
        })
        return true
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return false
        throw error
    }
}

/** Assinatura local da contratação; criada a partir da intenção (ou do metadata) quando ainda não existe. */
async function ensureSubscription(event: NormalizedEvent, origin: Origin, ctx: ProcessContext, now: Date): Promise<{ sub: SubDoc; created: boolean }> {
    const existing = await BillingSubscription.findOne({ gateway: ctx.gatewayId, subscriptionId: event.subscriptionId }).lean<SubDoc>()
    if (existing) return { sub: existing, created: false }
    const anchor = event.assinaturaCriadaEm ?? event.pagamento?.pagoEm ?? event.ocorridoEm ?? now
    const period = periodOf(event, anchor, origin.ciclo, now)
    try {
        const created = await BillingSubscription.create({
            companyId: new Types.ObjectId(origin.companyId),
            gateway: ctx.gatewayId,
            modo: ctx.modo,
            tipo: origin.tipo,
            subscriptionId: event.subscriptionId ?? "",
            checkoutId: event.checkoutId,
            customerId: event.customerId,
            intencaoId: origin.intencaoId,
            planoId: origin.planoId,
            planoNome: origin.planoNome,
            ciclo: origin.ciclo,
            versao: origin.versao,
            productId: origin.productId,
            quantidade: origin.quantidade,
            valorCentavos: event.valorCentavos ?? 0,
            estado: "ativa",
            vigente: false,
            ancora: anchor,
            periodoInicio: period.inicio,
            periodoFim: period.fim,
            proximaCobranca: event.proximaCobranca ?? period.fim,
            substituiId: origin.substituiAssinaturaId,
            ultimoEventoEm: event.ocorridoEm,
        })
        if (origin.intencaoId) await BillingCheckoutIntent.updateOne({ _id: origin.intencaoId }, { $set: { estado: "concluida" } })
        return { sub: created.toObject() as SubDoc, created: true }
    } catch (error) {
        // Duas entregas simultâneas da mesma contratação: a outra criou primeiro.
        if ((error as { code?: number }).code === 11000) {
            const raced = await BillingSubscription.findOne({ gateway: ctx.gatewayId, subscriptionId: event.subscriptionId }).lean<SubDoc>()
            if (raced) return { sub: raced, created: false }
        }
        throw error
    }
}

async function activatePlan(sub: SubDoc, now: Date): Promise<void> {
    const companyId = String(sub.companyId)
    // A assinatura nova passa a valer; a anterior (troca de ciclo ou de plano por checkout) é agendada para o fim do período.
    const previous = await BillingSubscription.find({ companyId: sub.companyId, tipo: "plano", vigente: true, _id: { $ne: sub._id } }).lean<SubDoc[]>()
    for (const old of previous) {
        const agenda = old.estado === "ativa" || old.estado === "em_retentativa" ? old.cancelamentoAgendadoPara ?? old.periodoFim : null
        await BillingSubscription.updateOne({ _id: old._id }, { $set: { vigente: false, ...(agenda ? { cancelamentoAgendadoPara: agenda } : {}) } })
        if (agenda && !old.cancelamentoAgendadoPara) await audit(companyId, old, "AGENDAR_CANCELAMENTO", { cancelamentoAgendadoPara: agenda, motivo: "Substituída por outra assinatura" })
    }
    await applySubscribedPlan(companyId, { planoId: sub.planoId, ciclo: sub.ciclo, desde: sub.periodoInicio ?? now }, "Assinatura contratada")
    // Só depois do plano aplicado: se a aplicação falhar, a assinatura continua `vigente: false` e o reenvio (ou o
    // "Reprocessar") termina a ativação (`needsActivation`).
    await BillingSubscription.updateOne({ _id: sub._id }, { $set: { vigente: true } })
}

/**
 * A contratação foi registrada mas o plano não chegou a ser aplicado (falha no meio do processamento): assinatura de
 * plano ainda renovando, não vigente, sem cancelamento agendado (a substituída por troca de ciclo tem) e sem outra
 * assinatura vigente mais nova.
 */
async function needsActivation(sub: SubDoc): Promise<boolean> {
    if (sub.tipo !== "plano" || sub.vigente || sub.cancelamentoAgendadoPara) return false
    if (sub.estado !== "ativa" && sub.estado !== "em_retentativa") return false
    const newer = await BillingSubscription.findOne({ companyId: sub.companyId, tipo: "plano", vigente: true, _id: { $ne: sub._id }, ancora: { $gt: sub.ancora } }).lean<SubDoc>()
    return !newer
}

async function finishActivation(sub: SubDoc, now: Date): Promise<boolean> {
    if (!(await needsActivation(sub))) return false
    const companyId = String(sub.companyId)
    await activatePlan(sub, now)
    await audit(companyId, sub, "CRIAR", { ciclo: sub.ciclo, valorCentavos: sub.valorCentavos, periodo: { inicio: sub.periodoInicio, fim: sub.periodoFim }, retomada: true })
    loggerFor({ companyId }).warn({ subscriptionId: sub.subscriptionId }, "[billing] Ativação do plano concluída na nova tentativa")
    return true
}

/** Encerra o acesso (plano volta ao padrão ou à sobreposição; vagas saem do limite). */
export async function endAccess(sub: SubDoc, now: Date, motivo: string): Promise<void> {
    const result = await BillingSubscription.updateOne({ _id: sub._id, estado: { $ne: "encerrada" } }, { $set: { estado: "encerrada", acessoAte: sub.acessoAte && sub.acessoAte < now ? sub.acessoAte : now } })
    if (result.modifiedCount === 0) return
    const companyId = String(sub.companyId)
    if (sub.tipo === "plano" && sub.vigente) await endSubscribedPlan(companyId, now, motivo)
    if (sub.tipo === "vagas") notifyTotalChanged(companyId, "usuarios")
    await audit(companyId, sub, "CANCELAR", { motivo, acessoAte: now })
}

async function onContracted(event: NormalizedEvent, origin: Origin, ctx: ProcessContext, now: Date): Promise<ProcessResult> {
    const { sub, created } = await ensureSubscription(event, origin, ctx, now)
    await recordPayment(event, sub, ctx.gatewayId)
    if (!created) {
        if (await finishActivation(sub, now)) return done("Ativação do plano concluída na nova tentativa", origin.companyId)
        return done("Contratação já registrada", origin.companyId)
    }
    if (sub.tipo === "plano") await activatePlan(sub, now)
    else notifyTotalChanged(origin.companyId, "usuarios")
    await audit(origin.companyId, sub, "CRIAR", { ciclo: sub.ciclo, valorCentavos: sub.valorCentavos, periodo: { inicio: sub.periodoInicio, fim: sub.periodoFim } })
    loggerFor({ companyId: origin.companyId }).info({ tipo: sub.tipo, planoId: sub.planoId, quantidade: sub.quantidade }, "[billing] Assinatura contratada")
    return done(null, origin.companyId)
}

async function onRenewed(event: NormalizedEvent, sub: SubDoc, ctx: ProcessContext, now: Date): Promise<ProcessResult> {
    const companyId = String(sub.companyId)
    if (sub.estado === "cancelada" || sub.estado === "encerrada") return ignored("Assinatura já cancelada", companyId)
    // Cancelamento prevalece: a renovação chegou com o cancelamento agendado ainda não enviado e já vencido.
    if (sub.cancelamentoAgendadoPara && !sub.enviadoAoGatewayEm) {
        const gateway = await ctx.gateway()
        await gateway.cancelSubscription(sub.subscriptionId)
        await BillingSubscription.updateOne({ _id: sub._id }, { $set: { enviadoAoGatewayEm: now, acessoAte: sub.cancelamentoAgendadoPara } })
        await recordPayment(event, sub, ctx.gatewayId)
        await audit(companyId, sub, "CANCELAR", { motivo: "Cancelamento agendado prevaleceu sobre a renovação", acessoAte: sub.cancelamentoAgendadoPara })
        loggerFor({ companyId }).warn({ subscriptionId: sub.subscriptionId }, "[billing] Renovação depois do prazo do cancelamento agendado: cancelada na hora")
        return done("Cancelamento agendado prevaleceu sobre a renovação", companyId)
    }
    const fresh = await recordPayment(event, sub, ctx.gatewayId)
    const period = periodOf(event, sub.ancora, sub.ciclo, now)
    if (period.inicio.getTime() <= sub.periodoInicio.getTime() && !fresh) return done("Renovação já registrada", companyId)
    await BillingSubscription.updateOne(
        { _id: sub._id },
        {
            $set: {
                estado: "ativa",
                periodoInicio: period.inicio > sub.periodoInicio ? period.inicio : sub.periodoInicio,
                periodoFim: period.fim > sub.periodoFim ? period.fim : sub.periodoFim,
                proximaCobranca: event.proximaCobranca ?? (period.fim > sub.periodoFim ? period.fim : sub.periodoFim),
                ...(event.valorCentavos !== null ? { valorCentavos: event.valorCentavos } : {}),
                ultimoEventoEm: event.ocorridoEm,
            },
        },
    )
    await audit(companyId, sub, "ATUALIZAR", { evento: "renovada", periodo: { inicio: period.inicio, fim: period.fim } })
    return done(null, companyId)
}

async function onPaymentFailed(event: NormalizedEvent, sub: SubDoc): Promise<ProcessResult> {
    const companyId = String(sub.companyId)
    if (sub.estado !== "ativa") return ignored(sub.estado === "em_retentativa" ? "Já em retentativa" : "Assinatura já cancelada", companyId)
    await BillingSubscription.updateOne({ _id: sub._id }, { $set: { estado: "em_retentativa", ultimoEventoEm: event.ocorridoEm } })
    await audit(companyId, sub, "ATUALIZAR", { evento: "cobranca_falhou" })
    return done(null, companyId)
}

async function onChangePending(event: NormalizedEvent, sub: SubDoc): Promise<ProcessResult> {
    const companyId = String(sub.companyId)
    if (!sub.trocaPendente) return ignored("Troca de plano sem pedido do Zaturno", companyId)
    if (event.trocaValorCentavos !== null) await BillingSubscription.updateOne({ _id: sub._id }, { $set: { "trocaPendente.valorCentavos": event.trocaValorCentavos } })
    return done(null, companyId)
}

async function onChangeApplied(event: NormalizedEvent, sub: SubDoc, ctx: ProcessContext, now: Date): Promise<ProcessResult> {
    const companyId = String(sub.companyId)
    if (sub.estado === "cancelada" || sub.estado === "encerrada") return ignored("Assinatura já cancelada", companyId)
    const change = sub.trocaPendente
    if (!change) return ignored("Troca de plano sem pedido do Zaturno", companyId)
    await recordPayment(event, sub, ctx.gatewayId)
    const period = periodOf(event, sub.ancora, sub.ciclo, now)
    await BillingSubscription.updateOne(
        { _id: sub._id },
        {
            $set: {
                planoId: change.planoId,
                planoNome: change.planoNome,
                productId: change.productId,
                versao: change.versao,
                valorCentavos: event.valorCentavos ?? change.valorCentavos ?? sub.valorCentavos,
                trocaPendente: null,
                estado: "ativa",
                periodoInicio: period.inicio > sub.periodoInicio ? period.inicio : sub.periodoInicio,
                periodoFim: period.fim > sub.periodoFim ? period.fim : sub.periodoFim,
                proximaCobranca: event.proximaCobranca ?? (period.fim > sub.periodoFim ? period.fim : sub.periodoFim),
                ultimoEventoEm: event.ocorridoEm,
            },
        },
    )
    if (sub.tipo === "plano" && sub.vigente) {
        await applySubscribedPlan(companyId, { planoId: change.planoId, ciclo: sub.ciclo, desde: event.pagamento?.pagoEm ?? now }, "Troca de plano aplicada")
    }
    await audit(companyId, { ...sub, planoId: change.planoId }, "ATUALIZAR", { evento: "troca_aplicada", de: sub.planoId, para: change.planoId })
    return done(null, companyId)
}

async function onCancelled(event: NormalizedEvent, sub: SubDoc, now: Date): Promise<ProcessResult> {
    const companyId = String(sub.companyId)
    if (sub.estado === "encerrada") return ignored("Assinatura já encerrada", companyId)
    if (sub.estado === "cancelada") return ignored("Cancelamento já registrado", companyId)
    const canceladaEm = event.canceladaEm ?? event.ocorridoEm ?? now
    if (cutsImmediately(event.causa, event.cancelaNoFimDoCiclo)) {
        await BillingSubscription.updateOne({ _id: sub._id }, { $set: { estado: "cancelada", causa: event.causa, canceladaEm, acessoAte: now, ultimoEventoEm: event.ocorridoEm } })
        await endAccess({ ...sub, estado: "cancelada", acessoAte: now }, now, `Assinatura encerrada (${event.causa})`)
        return done(null, companyId)
    }
    // Por nós (rotina ou dashboard) ou pelo portal: o acesso vale até o fim do período pago.
    const acessoAte = sub.cancelamentoAgendadoPara && sub.cancelamentoAgendadoPara < sub.periodoFim ? sub.cancelamentoAgendadoPara : sub.periodoFim
    await BillingSubscription.updateOne({ _id: sub._id }, { $set: { estado: "cancelada", causa: event.causa, canceladaEm, acessoAte, ultimoEventoEm: event.ocorridoEm } })
    await audit(companyId, sub, "CANCELAR", { causa: event.causa, acessoAte })
    if (acessoAte.getTime() <= now.getTime()) await endAccess({ ...sub, estado: "cancelada", acessoAte }, now, "Fim do período pago")
    return done(null, companyId)
}

export async function processBillingEvent(event: NormalizedEvent, ctx: ProcessContext): Promise<ProcessResult> {
    const now = ctx.now ?? new Date()
    if (event.tipo === "ignorado") return ignored(event.motivoIgnorado ?? "Evento não tratado")
    if (event.modo !== ctx.modo) return ignored("Evento de outro modo (Modo Teste × produção)")
    if (!event.subscriptionId) return ignored("Evento sem assinatura")
    await dbConnect()

    const existing = await BillingSubscription.findOne({ gateway: ctx.gatewayId, subscriptionId: event.subscriptionId }).lean<SubDoc>()
    const intent = existing ? null : await findIntent(event)
    const metaCompany = str(event.metadata?.companyId)
    const companyId = existing ? String(existing.companyId) : intent ? String(intent.companyId) : metaCompany
    if (!companyId || !Types.ObjectId.isValid(companyId)) return ignored("Assinatura sem vínculo com uma empresa do Zaturno")
    if (intent && metaCompany && metaCompany !== companyId) {
        loggerFor({ companyId }).warn({ metaCompany }, "[billing] metadata.companyId diverge da intenção local; vale a intenção")
    }
    const company = await Company.findById(companyId).select("_id").lean()
    if (!company) return ignored("Empresa inexistente ou removida", companyId)

    let sub = existing
    if (!sub) {
        const origin = originOf(event, intent, companyId)
        if (!origin) return ignored("Assinatura sem vínculo com o Zaturno", companyId)
        if (event.tipo === "contratada") {
            const result = await onContracted(event, origin, ctx, now)
            void publishCompanyBillingChanged(companyId)
            return result
        }
        // Fora de ordem: outro evento chegou antes da contratação — registra a assinatura e aplica a contratação primeiro.
        await onContracted({ ...event, tipo: "contratada" }, origin, ctx, now)
        sub = await BillingSubscription.findOne({ gateway: ctx.gatewayId, subscriptionId: event.subscriptionId }).lean<SubDoc>()
        if (!sub) return ignored("Assinatura não registrada", companyId)
    } else if (event.tipo !== "cancelada" && sub.ultimoEventoEm && event.ocorridoEm.getTime() < sub.ultimoEventoEm.getTime()) {
        return ignored("Evento mais antigo que o último aplicado", companyId)
    }

    let result: ProcessResult
    switch (event.tipo) {
        case "contratada":
            // Reenvio da contratação (retentativa do gateway, "Reprocessar" ou id novo pelo dashboard): não reaplica o
            // plano já ativo, mas termina a ativação que falhou no meio.
            await recordPayment(event, sub, ctx.gatewayId)
            result = (await finishActivation(sub, now))
                ? done("Ativação do plano concluída na nova tentativa", companyId)
                : done("Contratação já registrada", companyId)
            break
        case "renovada":
            result = await onRenewed(event, sub, ctx, now)
            break
        case "cobranca_falhou":
            result = await onPaymentFailed(event, sub)
            break
        case "troca_pendente":
            result = await onChangePending(event, sub)
            break
        case "troca_aplicada":
            result = await onChangeApplied(event, sub, ctx, now)
            break
        case "cancelada":
            result = await onCancelled(event, sub, now)
            break
    }
    void publishCompanyBillingChanged(companyId)
    return result
}
