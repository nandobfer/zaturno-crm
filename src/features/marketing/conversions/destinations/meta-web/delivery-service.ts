import type { Model } from "mongoose"
import { MarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { observeMetaWebAttempt, observeMetaWebFailure, observeMetaWebHttp, observeMetaWebImpediments, observeMetaWebSharedKey } from "@/lib/analytics/metrics"
import { countWebAcceptance, countWebConclusion } from "../../services/meta-fact"
import { metaDeliveryEngine } from "../meta/delivery-engine"
import { META_WEB_CHANNEL } from "./constants"
import { webSimulation, webTransmission } from "./connector"
import { loadWebCase, metaWebDestination, type WebDeliveryCase } from "./delivery-case"

/** Meta Ads (ZC-99) no motor de envio compartilhado com a Meta Ads — WhatsApp. */
const engine = metaDeliveryEngine<WebDeliveryCase>({
    canal: META_WEB_CHANNEL,
    vinculos: MarketingMetaWebConnection as unknown as Model<never>,
    carregar: loadWebCase,
    destino: (item, delivery) => metaWebDestination(item.connection!, delivery.eventoMeta!),
    simular: (holder, delivery) => webSimulation(holder, delivery.eventoMeta!),
    transmitir: (holder, delivery, onHttp, beforeSend) =>
        webTransmission(
            holder,
            delivery.eventoMeta!,
            (sent) => {
                onHttp(sent)
                if (sent.tipo === "falha" || sent.tipo === "incerto") observeMetaWebFailure(sent.motivo)
                const { conversion, connection } = holder.current
                if (conversion.acontecimento === "submissao_site" && connection?.pixel.modo === "existente") observeMetaWebSharedKey("presente")
            },
            beforeSend,
        ),
    telemetria: {
        tentativa: (modo, situacao) => observeMetaWebAttempt(modo, situacao),
        impedimentos: (items) => observeMetaWebImpediments(items),
        http: (resultado) => observeMetaWebHttp(resultado),
        conclusao: (...args) => countWebConclusion(...args),
        aceite: (...args) => countWebAcceptance(...args),
    },
})

export const processMetaWebDelivery = engine.processar
export const markInterruptedWebDispatches = engine.marcarInterrompidos
