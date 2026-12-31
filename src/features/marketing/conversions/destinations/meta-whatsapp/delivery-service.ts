import type { Model } from "mongoose"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { observeMetaAttempt, observeMetaBlocks, observeMetaHttp } from "@/lib/analytics/metrics"
import { countAcceptance, countConclusion } from "../../services/meta-fact"
import { metaDeliveryEngine } from "../meta/delivery-engine"
import { META_WHATSAPP_CHANNEL, type MetaEvent } from "./constants"
import { simulationConnector, transmissionConnector } from "./connector"
import { loadDeliveryCase, metaDestination, type DeliveryCase } from "./delivery-case"

/** Meta Ads — WhatsApp (ZC-100) no motor de envio compartilhado com a Meta Ads (ZC-99). */
export { settlementOf, type MetaStep } from "../meta/delivery-engine"

const engine = metaDeliveryEngine<DeliveryCase>({
    canal: META_WHATSAPP_CHANNEL,
    vinculos: MarketingMetaWhatsAppConnection as unknown as Model<never>,
    carregar: (delivery, context) => loadDeliveryCase({ ...delivery, eventoMeta: delivery.eventoMeta as MetaEvent }, context),
    destino: (item, delivery) => metaDestination(item.connection!, delivery.eventoMeta as MetaEvent),
    simular: (holder, delivery) => simulationConnector(holder, delivery.eventoMeta as MetaEvent),
    transmitir: (holder, delivery, onHttp, beforeSend) => transmissionConnector(holder, delivery.eventoMeta as MetaEvent, onHttp, beforeSend),
    // Lidas a cada uso: a coleta pode mudar entre rodadas.
    telemetria: {
        tentativa: (modo, situacao) => observeMetaAttempt(modo, situacao),
        impedimentos: (items) => observeMetaBlocks(items),
        http: (resultado) => observeMetaHttp(resultado),
        conclusao: (...args) => countConclusion(...args),
        aceite: (...args) => countAcceptance(...args),
    },
})

export const processMetaDelivery = engine.processar
export const markInterruptedDispatches = engine.marcarInterrompidos
