import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { dbConnect } from "@/lib/db"
import { BillingEvent, type IBillingEvent } from "@/lib/db/models/BillingEvent"
import { BillingGatewayState, gatewayStateId } from "@/lib/db/models/BillingGatewayState"
import { getIntegration } from "@/lib/integrations/config"
import { integrationDebugChannel } from "@/lib/integrations/catalog"
import { loggerFor } from "@/lib/logger"
import { buildGateway, loadPaymentsSettings, webhookCodecOf, PAYMENTS_NOT_CONFIGURED, PAYMENTS_NOT_CONFIGURED_MESSAGE } from "@/lib/payments/resolve"
import type { DeliveryHeaders, NormalizedEvent, PaymentGatewayId } from "@/lib/payments/types"
import { publishToChannels } from "@/lib/pusher/channels"
import { AUDIT_SUBSCRIPTION_ENTITY, BILLING_EVENT_RECORDED_EVENT } from "../constants"
import { processBillingEvent, type ProcessContext } from "./event-processor"

/**
 * Entrada do webhook de pagamentos (ZC-23). Ordem: verificação (segredo + integridade) ANTES de qualquer efeito →
 * leitura do evento → idempotência pelo `id` do evento → efeito → registro. O processamento acontece dentro da
 * requisição: falha responde 500 e o gateway tenta de novo; o admin também pode reprocessar pela tela.
 */

export interface IntakeResponse {
    status: number
    body: Record<string, unknown>
}

const log = () => loggerFor({ module: "billing-webhook" })

// Recusas: no máximo uma gravação por minuto por processo; o total é aproximado (a reciclagem da instância zera o acumulado).
const REJECTION_FLUSH_MS = 60_000
const rejections = { pending: 0, lastAt: null as Date | null, flushedAt: 0 }

async function noteRejection(gatewayId: PaymentGatewayId, modo: string, now = new Date()): Promise<void> {
    rejections.pending += 1
    rejections.lastAt = now
    if (now.getTime() - rejections.flushedAt < REJECTION_FLUSH_MS) return
    const total = rejections.pending
    rejections.pending = 0
    rejections.flushedAt = now.getTime()
    try {
        await dbConnect()
        await BillingGatewayState.updateOne(
            { _id: gatewayStateId(gatewayId, modo) },
            { $inc: { "recusas.total": total }, $set: { "recusas.ultimaEm": rejections.lastAt } },
            { upsert: true },
        )
    } catch (error) {
        log().warn({ err: error instanceof Error ? error.message : error }, "[billing] Falha ao registrar a recusa do webhook")
    }
}

/** Só para testes: zera o acumulado em memória das recusas. */
export function resetRejectionBufferForTests(): void {
    rejections.pending = 0
    rejections.lastAt = null
    rejections.flushedAt = 0
}

/** Segredos aceitos: o atual e o anterior (troca em curso) dos dois modos — cada modo tem o próprio webhook. */
async function acceptedSecrets(): Promise<string[]> {
    const { values } = await getIntegration("pagamentos")
    return [values.webhookSecretTeste, values.webhookSecretAnteriorTeste, values.webhookSecretProducao, values.webhookSecretAnteriorProducao]
        .map((value) => value?.trim() ?? "")
        .filter((value) => value.length >= 32)
}

function contextFor(gatewayId: PaymentGatewayId, modo: string): ProcessContext {
    return {
        gatewayId,
        modo,
        gateway: async () => {
            const settings = await loadPaymentsSettings()
            if (settings.gatewayId !== gatewayId || !settings.apiKey || !settings.keyMatchesMode) {
                throw new DomainError(409, PAYMENTS_NOT_CONFIGURED_MESSAGE, PAYMENTS_NOT_CONFIGURED)
            }
            return buildGateway(gatewayId, settings.apiKey, settings.modo)
        },
    }
}

async function announce(record: Pick<IBillingEvent, "eventId" | "resultado">): Promise<void> {
    await publishToChannels([integrationDebugChannel("pagamentos")], BILLING_EVENT_RECORDED_EVENT, { eventId: record.eventId, resultado: record.resultado })
}

/** Processa um evento já verificado e grava o resultado no registro de eventos. */
async function runEvent(gatewayId: PaymentGatewayId, event: NormalizedEvent, configuredMode: string): Promise<IntakeResponse> {
    try {
        const result = await processBillingEvent(event, contextFor(gatewayId, configuredMode))
        await BillingEvent.updateOne(
            { gateway: gatewayId, eventId: event.eventId },
            { $set: { resultado: result.resultado, motivo: result.motivo, companyId: result.companyId, tipo: event.tipo, processadoEm: new Date(), processandoDesde: null } },
        )
        await announce({ eventId: event.eventId, resultado: result.resultado })
        return { status: 200, body: { received: true, resultado: result.resultado } }
    } catch (error) {
        const motivo = error instanceof Error ? error.message : "Falha ao processar o evento"
        const companyId = typeof event.metadata?.companyId === "string" ? event.metadata.companyId : undefined
        loggerFor({ companyId, module: "billing-webhook" }).error({ err: error, eventId: event.eventId, tipo: event.tipo }, "[billing] Falha ao processar o evento do gateway")
        await BillingEvent.updateOne({ gateway: gatewayId, eventId: event.eventId }, { $set: { resultado: "falha", motivo, processadoEm: new Date(), processandoDesde: null } })
        await recordAudit({
            companyId: companyId ?? null,
            userId: "system",
            authId: "system",
            entidade: AUDIT_SUBSCRIPTION_ENTITY,
            entidadeId: event.subscriptionId ?? event.eventId,
            acao: "ATUALIZAR",
            depois: { evento: event.eventoBruto, eventId: event.eventId, falha: motivo },
        })
        await announce({ eventId: event.eventId, resultado: "falha" })
        return { status: 500, body: { received: false } }
    }
}

export async function handlePaymentsWebhook(gatewayId: PaymentGatewayId, input: { rawBody: Buffer; headers: DeliveryHeaders; url: string }): Promise<IntakeResponse> {
    const codec = webhookCodecOf(gatewayId)
    const settings = await loadPaymentsSettings()
    const secrets = await acceptedSecrets()
    if (!codec.verifyDelivery({ ...input, secrets })) {
        await noteRejection(gatewayId, settings.modo)
        return { status: 401, body: { error: "Unauthorized" } }
    }

    let json: unknown
    try {
        json = JSON.parse(input.rawBody.toString("utf8"))
    } catch {
        return { status: 400, body: { error: "Invalid JSON" } }
    }
    const event = codec.normalizeEvent(json)
    if (!event) return { status: 200, body: { received: true, resultado: "ignorado" } }

    await dbConnect()
    const now = new Date()
    const existing = await BillingEvent.findOne({ gateway: gatewayId, eventId: event.eventId }).lean<IBillingEvent>()
    if (existing && (existing.resultado === "processado" || existing.resultado === "ignorado")) {
        return { status: 200, body: { received: true, resultado: existing.resultado } }
    }
    if (existing) {
        // Falha real (ou processamento abandonado) é retentável; em curso, a entrega repetida espera (503).
        if (!(await claimEvent(existing._id, now, { payload: json }))) return IN_PROGRESS
    } else {
        try {
            await BillingEvent.create({
                gateway: gatewayId,
                eventId: event.eventId,
                modo: event.modo,
                eventoBruto: event.eventoBruto,
                tipo: event.tipo,
                resultado: "processando",
                motivo: "Em processamento",
                processandoDesde: now,
                tentativas: 1,
                payload: json,
                recebidoEm: now,
            })
        } catch (error) {
            // Outra entrega do mesmo evento acabou de começar: o gateway tenta de novo mais tarde.
            if ((error as { code?: number }).code === 11000) return IN_PROGRESS
            throw error
        }
    }
    return runEvent(gatewayId, event, settings.modo)
}

/** Prazo do processamento em curso: acima dele (rota com `maxDuration` de 60 s), a execução foi abandonada e pode ser retomada. */
export const PROCESSING_LEASE_MS = 2 * 60 * 1000

const IN_PROGRESS: IntakeResponse = { status: 503, body: { received: false } }

/**
 * Reivindica o evento para processar (atômico): só uma execução por vez. Vale para a falha real e para o
 * processamento abandonado (sem resposta há mais que o prazo); em curso dentro do prazo, devolve `false`.
 */
async function claimEvent(id: IBillingEvent["_id"], now: Date, extra: Record<string, unknown> = {}): Promise<boolean> {
    const result = await BillingEvent.updateOne(
        {
            _id: id,
            $or: [{ resultado: "falha" }, { resultado: "processando", processandoDesde: { $lt: new Date(now.getTime() - PROCESSING_LEASE_MS) } }],
        },
        { $set: { resultado: "processando", processandoDesde: now, ...extra }, $inc: { tentativas: 1 } },
    )
    return result.modifiedCount > 0
}

/** "Reprocessar" (tela da integração): só eventos com falha, a partir do corpo guardado. */
export async function reprocessBillingEvent(id: string, actor: { userId: string; authId: string }): Promise<{ resultado: string; motivo: string | null }> {
    await dbConnect()
    const record = await BillingEvent.findById(id).lean<IBillingEvent>().catch(() => null)
    if (!record) throw new DomainError(404, "Evento não encontrado")
    if (record.resultado !== "falha") throw new DomainError(409, "Só eventos com falha podem ser reprocessados", "EVENT_NOT_FAILED")
    const gatewayId = record.gateway as PaymentGatewayId
    const event = webhookCodecOf(gatewayId).normalizeEvent(record.payload)
    if (!event) throw new DomainError(409, "O corpo guardado deste evento não pode ser lido", "EVENT_UNREADABLE")
    const settings = await loadPaymentsSettings()
    if (!(await claimEvent(record._id, new Date()))) throw new DomainError(409, "Este evento já está sendo processado", "EVENT_IN_PROGRESS")
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "Integracao",
        entidadeId: "pagamentos",
        acao: "EXECUTAR",
        depois: { reprocessar: record.eventId },
    })
    await runEvent(gatewayId, event, settings.modo)
    const after = await BillingEvent.findById(id).select("resultado motivo").lean<Pick<IBillingEvent, "resultado" | "motivo">>()
    return { resultado: after?.resultado ?? "falha", motivo: after?.motivo ?? null }
}
