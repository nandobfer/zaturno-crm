import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Eventos recebidos pelo webhook de pagamentos (ZC-23, `billing_events`). Único por gateway + `eventId`
 * (as retentativas automáticas repetem o `id`). O corpo fica guardado por 90 dias para o "Reprocessar"
 * da tela da integração; o CPF/CNPJ já chega mascarado pelo gateway.
 */
/** `processando`: uma entrega está em curso (com `processandoDesde`); entregas repetidas esperam até o prazo. */
export type BillingEventResult = "processado" | "ignorado" | "falha" | "processando"

export interface IBillingEvent {
    _id: Types.ObjectId
    gateway: string
    eventId: string
    modo: string
    eventoBruto: string
    tipo: string
    companyId: Types.ObjectId | null
    resultado: BillingEventResult
    motivo: string | null
    tentativas: number
    processandoDesde: Date | null
    payload: unknown
    recebidoEm: Date
    processadoEm: Date | null
}

const billingEventSchema = new Schema<IBillingEvent>(
    {
        gateway: { type: String, required: true },
        eventId: { type: String, required: true },
        modo: { type: String, required: true },
        eventoBruto: { type: String, required: true },
        tipo: { type: String, required: true },
        companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null, index: true },
        resultado: { type: String, enum: ["processado", "ignorado", "falha", "processando"], required: true },
        motivo: { type: String, default: null },
        tentativas: { type: Number, default: 1 },
        processandoDesde: { type: Date, default: null },
        payload: { type: Schema.Types.Mixed, default: null },
        recebidoEm: { type: Date, required: true },
        processadoEm: { type: Date, default: null },
    },
    { collection: "billing_events", versionKey: false },
)

billingEventSchema.index({ gateway: 1, eventId: 1 }, { unique: true })
billingEventSchema.index({ recebidoEm: -1 })
billingEventSchema.index({ recebidoEm: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 })

export const BillingEvent: Model<IBillingEvent> =
    (mongoose.models.BillingEvent as Model<IBillingEvent>) || mongoose.model<IBillingEvent>("BillingEvent", billingEventSchema)
