import { Types } from "mongoose"
import type { BillingEventStore, GatewayStateStore, PagamentosServerOptions } from "@nandobfer/integracoes/pagamentos/server"
import { dbConnect } from "@/lib/db"
import { BillingEvent, type IBillingEvent } from "@/lib/db/models/BillingEvent"
import { BillingGatewayState, gatewayStateId, type IBillingGatewayState } from "@/lib/db/models/BillingGatewayState"
import { Company } from "@/lib/db/models/Company"
import { isPublicHttpsUrl } from "@/lib/http/app-base-url"
import { writeManagedSecrets } from "@/lib/integrations/managed-secrets"
import { publicBaseOf } from "../server/request-origin"
import { AUDIT_SUBSCRIPTION_ENTITY } from "../constants"
import { processBillingEvent } from "./event-processor"

/**
 * Injeções do CRM no módulo `@nandobfer/integracoes/pagamentos` (ZC-71): o estado do webhook por gateway e modo
 * (`billing_gateway_states`), o registro de eventos (`billing_events`, idempotência pelo `id` do evento e trava de
 * processamento), o efeito de cada evento nos planos e vagas das empresas (`processBillingEvent`), os segredos do
 * webhook gravados cifrados e a URL pública do app. O contrato do gateway e o adapter do AbacatePay são do módulo.
 */

export const gatewayStateStore: GatewayStateStore = {
    async read(gatewayId, modo) {
        await dbConnect()
        return BillingGatewayState.findById(gatewayStateId(gatewayId, modo)).lean<IBillingGatewayState>()
    },
    async saveWebhook(gatewayId, modo, value) {
        await dbConnect()
        await BillingGatewayState.updateOne({ _id: gatewayStateId(gatewayId, modo) }, { $set: value }, { upsert: true })
    },
    async noteRejections(gatewayId, modo, total, lastAt) {
        await dbConnect()
        await BillingGatewayState.updateOne({ _id: gatewayStateId(gatewayId, modo) }, { $inc: { "recusas.total": total }, $set: { "recusas.ultimaEm": lastAt } }, { upsert: true })
    },
}

const toStored = (row: IBillingEvent) => ({ id: String(row._id), gateway: row.gateway, eventId: row.eventId, resultado: row.resultado, payload: row.payload })

export const billingEventStore: BillingEventStore = {
    async find(gatewayId, eventId) {
        await dbConnect()
        const row = await BillingEvent.findOne({ gateway: gatewayId, eventId }).lean<IBillingEvent>()
        return row ? toStored(row) : null
    },
    async findById(id) {
        if (!Types.ObjectId.isValid(id)) return null
        await dbConnect()
        const row = await BillingEvent.findById(id).lean<IBillingEvent>()
        return row ? toStored(row) : null
    },
    async create({ gateway, event, payload, at }) {
        await dbConnect()
        try {
            await BillingEvent.create({
                gateway,
                eventId: event.eventId,
                modo: event.modo,
                eventoBruto: event.eventoBruto,
                tipo: event.tipo,
                resultado: "processando",
                motivo: "Em processamento",
                processandoDesde: at,
                tentativas: 1,
                payload,
                recebidoEm: at,
            })
            return true
        } catch (error) {
            // Outra entrega do mesmo evento acabou de começar: o gateway tenta de novo mais tarde.
            if ((error as { code?: number }).code === 11000) return false
            throw error
        }
    },
    async claim(id, at, leaseMs, extra = {}) {
        await dbConnect()
        const result = await BillingEvent.updateOne(
            { _id: id, $or: [{ resultado: "falha" }, { resultado: "processando", processandoDesde: { $lt: new Date(at.getTime() - leaseMs) } }] },
            { $set: { resultado: "processando", processandoDesde: at, ...extra }, $inc: { tentativas: 1 } },
        )
        return result.modifiedCount > 0
    },
    async finish(gatewayId, eventId, result) {
        await dbConnect()
        await BillingEvent.updateOne(
            { gateway: gatewayId, eventId },
            {
                $set: {
                    resultado: result.resultado,
                    motivo: result.motivo,
                    ...(result.companyId !== undefined ? { companyId: result.companyId } : {}),
                    ...(result.tipo ? { tipo: result.tipo } : {}),
                    processadoEm: new Date(),
                    processandoDesde: null,
                },
            },
        )
    },
    async list(limit) {
        await dbConnect()
        const rows = await BillingEvent.find({}).sort({ recebidoEm: -1 }).limit(limit).select("-payload").lean<IBillingEvent[]>()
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
    },
}

export const PAGAMENTOS_MODULE_OPTIONS: PagamentosServerOptions = {
    state: gatewayStateStore,
    events: billingEventStore,
    onPaymentEvent: async (event, context) => {
        const result = await processBillingEvent(event, context)
        return { resultado: result.resultado, motivo: result.motivo, companyId: result.companyId ?? null }
    },
    writeManagedSecrets: (values, actorId) => writeManagedSecrets("pagamentos", values, actorId),
    publicBaseUrl: publicBaseOf,
    isPublicHttpsUrl,
    subscriptionAuditEntity: AUDIT_SUBSCRIPTION_ENTITY,
}
