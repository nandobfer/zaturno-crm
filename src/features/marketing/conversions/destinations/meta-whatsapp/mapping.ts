import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import type { IMarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { META_EVENT_FACT, type MetaEvent } from "./constants"

/** Vigência do vínculo diante de um fato (ZC-100). Puro. */

/** Mapeamento que valia no instante do fato. */
export function mappedEvent({ mapeamentos }: Pick<IMarketingMetaWhatsAppConnection, "mapeamentos">, { acontecimento, eventos, ocorridaEm }: Pick<IMarketingConversion, "acontecimento" | "eventos" | "ocorridaEm">): MetaEvent | null {
    const at = ocorridaEm.getTime()
    const ids = new Set(eventos.map((event) => String(event.definitionId)))
    const mapping = mapeamentos.find((item) => META_EVENT_FACT[item.eventoMeta] === acontecimento && ids.has(String(item.definitionId)) && item.desde.getTime() <= at && (!item.ate || item.ate.getTime() > at))
    return mapping?.eventoMeta ?? null
}

/** Transmissão só para fatos posteriores à ativação; vínculo pausado não recebe nada. */
export function modeFor({ modo, ativadaEm }: Pick<IMarketingMetaWhatsAppConnection, "modo" | "ativadaEm">, ocorridaEm: Date): "simulacao" | "transmissao" | null {
    if (modo === "simulacao") return "simulacao"
    return modo === "transmissao" && ativadaEm && ativadaEm.getTime() <= ocorridaEm.getTime() ? "transmissao" : null
}
