import type { ConversionEnvelope } from "../../destination-contract"
import { META_EVENT_FACT, type MetaEvent } from "./constants"

/** Evento de Business Messaging da Conversions API. Só estes campos saem do CRM. */
export interface MetaConversionEvent {
    event_name: MetaEvent
    event_time: number
    action_source: "business_messaging"
    messaging_channel: "whatsapp"
    user_data: { whatsapp_business_account_id: string; ctwa_clid: string }
    custom_data?: { value: number; currency: string }
}

export const hasValidValue = (valor: ConversionEnvelope["valor"]): valor is { total: number; moeda: string } => Boolean(valor && Number.isFinite(valor.total) && valor.total > 0 && /^[A-Z]{3}$/.test(valor.moeda))

/** O horário é o do fato, nunca o do envio; o clique vai como a Meta mandou. */
export function buildMetaEvent(envelope: Pick<ConversionEnvelope, "evento" | "momento" | "valor">, target: { eventoMeta: MetaEvent; wabaId: string; ctwaClid: string }): MetaConversionEvent {
    if (META_EVENT_FACT[target.eventoMeta] !== envelope.evento.acontecimento) throw new Error("Acontecimento incompatível com o evento da Meta")
    const event: MetaConversionEvent = {
        event_name: target.eventoMeta,
        event_time: Math.floor(envelope.momento.ocorridaEm.getTime() / 1000),
        action_source: "business_messaging",
        messaging_channel: "whatsapp",
        user_data: { whatsapp_business_account_id: target.wabaId, ctwa_clid: target.ctwaClid },
    }
    if (target.eventoMeta !== "Purchase") return event
    if (!hasValidValue(envelope.valor)) throw new Error("Compra sem valor válido")
    return { ...event, custom_data: { value: Math.round(envelope.valor.total * 100) / 100, currency: envelope.valor.moeda } }
}
