import type { ConversionEnvelope } from "../../destination-contract"
import { ACTION_SOURCE_OF, PURCHASE_EVENT, type ActionSource } from "./constants"
import { isCompatible } from "./mapping"

/** Dados de correspondência já protegidos: e-mail e telefone só como SHA-256. */
export interface MatchData {
    em?: [string]
    ph?: [string]
    fbc?: string
    fbp?: string
    client_user_agent?: string
}

/** Evento da Conversions API. Só estes campos saem do CRM. */
export interface MetaWebEvent {
    event_name: string
    event_time: number
    event_id: string
    action_source: ActionSource
    event_source_url?: string
    user_data: MatchData
    custom_data?: { value: number; currency: string }
}

export interface WebEventTarget {
    eventoMeta: string
    /** Id do envio, igual ao do Pixel, ou o da ocorrência. Não muda entre tentativas. */
    eventId: string
    pagina: string | null
    correspondencia: MatchData
}

export const hasMatch = ({ em, ph, fbc, fbp }: MatchData) => Boolean(em || ph || fbc || fbp)

const validValue = (valor: ConversionEnvelope["valor"]): valor is { total: number; moeda: string } => Boolean(valor && Number.isFinite(valor.total) && valor.total > 0 && /^[A-Z]{3}$/.test(valor.moeda))

/** O horário é o do fato, nunca o do envio. Navegador, cookies e página só acompanham uma conversão no site. */
export function buildWebEvent({ evento, momento, valor, origem }: Pick<ConversionEnvelope, "evento" | "momento" | "valor" | "origem">, { eventoMeta, eventId, pagina, correspondencia }: WebEventTarget): MetaWebEvent {
    if (!isCompatible(evento.acontecimento, eventoMeta)) throw new Error("Acontecimento incompatível com o evento da Meta")
    const source = origem.canalConversao && ACTION_SOURCE_OF[origem.canalConversao]
    if (!source) throw new Error("Conversão sem canal comprovado")
    if (!hasMatch(correspondencia)) throw new Error("Conversão sem dados de correspondência")
    const site = source === "website"
    if (site && !(pagina && correspondencia.client_user_agent)) throw new Error("Conversão do site sem página ou navegador")
    const { em, ph } = correspondencia
    const event: MetaWebEvent = {
        event_name: eventoMeta,
        event_time: Math.floor(momento.ocorridaEm.getTime() / 1000),
        event_id: eventId,
        action_source: source,
        ...(site ? { event_source_url: pagina! } : {}),
        user_data: site ? { ...correspondencia } : { ...(em ? { em } : {}), ...(ph ? { ph } : {}) },
    }
    if (eventoMeta !== PURCHASE_EVENT) return event
    if (!validValue(valor)) throw new Error("Compra sem valor válido")
    return { ...event, custom_data: { value: Math.round(valor.total * 100) / 100, currency: valor.moeda } }
}
