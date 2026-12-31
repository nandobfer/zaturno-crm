import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import type { IMarketingMetaWebConnection, IWebEventMapping } from "@/lib/db/models/MarketingMetaWebConnection"
import { PURCHASE_EVENT } from "./constants"

/** Vigência dos mapeamentos da Meta Ads (ZC-99). Puro. */

type Fact = Pick<IMarketingConversion, "acontecimento" | "eventos" | "ocorridaEm">

/** Compra é só a venda: qualquer outro fato não tem valor aceito. */
export const isCompatible = (acontecimento: IMarketingConversion["acontecimento"], eventoMeta: string) => (acontecimento === "venda") === (eventoMeta === PURCHASE_EVENT)

const inForce = ({ desde, ate }: IWebEventMapping, at: number) => desde.getTime() <= at && (!ate || ate.getTime() > at)

/** Mapeamento que valia no instante do fato. */
export function mappedWebEvent({ mapeamentos }: Pick<IMarketingMetaWebConnection, "mapeamentos">, { acontecimento, eventos, ocorridaEm }: Fact): string | null {
    const ids = new Set(eventos.map((event) => String(event.definitionId)))
    const found = mapeamentos.find((item) => ids.has(String(item.definitionId)) && isCompatible(acontecimento, item.eventoMeta) && inForce(item, ocorridaEm.getTime()))
    return found?.eventoMeta ?? null
}

/** Transmissão só para fatos posteriores à ativação; vínculo pausado ou revogado não recebe nada. */
export function webModeFor({ modo, ativadaEm }: Pick<IMarketingMetaWebConnection, "modo" | "ativadaEm">, ocorridaEm: Date): "simulacao" | "transmissao" | null {
    if (modo === "simulacao") return "simulacao"
    return modo === "transmissao" && ativadaEm && ativadaEm.getTime() <= ocorridaEm.getTime() ? "transmissao" : null
}

export interface FactSite {
    /** O fato é um envio de formulário. */
    formulario: boolean
    /** Site do envio ou, num fato do CRM, o do formulário que criou o lead. */
    siteId: unknown
}

export interface Route<C> {
    connection: C
    eventoMeta: string
    modo: "simulacao" | "transmissao"
}

/**
 * Vínculos que recebem o fato. Um envio vai só a quem atende o site dele. Um fato do CRM prefere o vínculo do site que
 * trouxe o lead; sem site, ou sem vínculo dele, os que não atendem site algum.
 */
export function routeFact<C extends Pick<IMarketingMetaWebConnection, "mapeamentos" | "modo" | "ativadaEm" | "siteIds">>(connections: readonly C[], fact: Fact, { formulario, siteId }: FactSite): Route<C>[] {
    const routes = connections.flatMap((connection): Route<C>[] => {
        const eventoMeta = mappedWebEvent(connection, fact)
        const modo = webModeFor(connection, fact.ocorridaEm)
        return eventoMeta && modo ? [{ connection, eventoMeta, modo }] : []
    })
    const own = siteId ? routes.filter(({ connection }) => servesSite(connection, siteId)) : []
    if (formulario || own.length > 0) return own
    const siteless = routes.filter(({ connection }) => connection.siteIds.length === 0)
    return siteless.length > 0 || siteId ? siteless : routes
}

/** O fato de um site só vai ao vínculo que atende aquele site; os do CRM não têm site e valem em qualquer um. */
export const servesSite = ({ siteIds }: Pick<IMarketingMetaWebConnection, "siteIds">, siteId: unknown) => siteId === null || siteIds.some((id) => String(id) === String(siteId))
