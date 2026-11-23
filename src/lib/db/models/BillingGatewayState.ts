import mongoose, { Schema, type Model } from "mongoose"

/**
 * Estado do gateway por modo (ZC-23, `billing_gateway_state`, `_id = "{gateway}:{modo}"`): webhook registrado
 * e as recusas do webhook. As recusas ficam em campos próprios (nunca no do último evento válido), gravadas no
 * máximo uma vez por minuto por processo — o total é aproximado.
 */
export interface IBillingGatewayState {
    _id: string
    webhookId: string | null
    webhookUrl: string | null
    registradoEm: Date | null
    registradoPor: string | null
    /** Webhook antigo que ainda não conseguimos remover depois de "Registrar de novo". */
    webhookAnteriorId: string | null
    recusas: { total: number; ultimaEm: Date | null }
}

const billingGatewayStateSchema = new Schema<IBillingGatewayState>(
    {
        _id: { type: String, required: true },
        webhookId: { type: String, default: null },
        webhookUrl: { type: String, default: null },
        registradoEm: { type: Date, default: null },
        registradoPor: { type: String, default: null },
        webhookAnteriorId: { type: String, default: null },
        recusas: {
            total: { type: Number, default: 0 },
            ultimaEm: { type: Date, default: null },
        },
    },
    { collection: "billing_gateway_state", versionKey: false },
)

export const BillingGatewayState: Model<IBillingGatewayState> =
    (mongoose.models.BillingGatewayState as Model<IBillingGatewayState>) ||
    mongoose.model<IBillingGatewayState>("BillingGatewayState", billingGatewayStateSchema)

export function gatewayStateId(gateway: string, modo: string): string {
    return `${gateway}:${modo}`
}
