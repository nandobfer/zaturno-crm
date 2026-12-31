import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import type { IMarketingMetaWebConnection, IWebEventMapping } from "@/lib/db/models/MarketingMetaWebConnection"
import type { IMarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { siteReference } from "../../utils/form-reference"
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

/** Um fato do CRM sem site de origem só vai a quem o aceita: o vínculo sem sites ou o que marcou essa opção. */
const takesSiteless = ({ siteIds, semSite }: Pick<IMarketingMetaWebConnection, "siteIds" | "semSite">) => siteIds.length === 0 || semSite

type Routed = Pick<IMarketingMetaWebConnection, "mapeamentos" | "modo" | "ativadaEm" | "siteIds" | "semSite">

/**
 * Vínculos que recebem o fato. Um envio vai só a quem atende o site dele. Um fato do CRM vai ao vínculo do site que
 * trouxe o lead ou, se nenhum o atende, aos que não têm sites; sem site de origem, aos que aceitam esses fatos.
 */
export function routeFact<C extends Routed>(connections: readonly C[], fact: Fact, { formulario, siteId }: FactSite): Route<C>[] {
    const routes = connections.flatMap((connection): Route<C>[] => {
        const eventoMeta = mappedWebEvent(connection, fact)
        const modo = webModeFor(connection, fact.ocorridaEm)
        return eventoMeta && modo ? [{ connection, eventoMeta, modo }] : []
    })
    const own = siteId ? routes.filter(({ connection }) => servesSite(connection, siteId)) : []
    if (formulario || own.length > 0) return own
    return routes.filter(({ connection }) => (siteId ? connection.siteIds.length === 0 : takesSiteless(connection)))
}

type Rule = Pick<IMarketingEventDefinition, "acontecimento" | "referencia">

export interface SharedFact<C> {
    connections: C[]
    /** Só concorrem quando o fato do CRM não tem site de origem. */
    semSite: boolean
}

/** Depois de qualquer ativação ou mapeamento: só o que está em vigor sem data de fim ainda vale. */
const ANY_FUTURE = new Date(8.64e15)

/**
 * Fatos que mais de um vínculo transmitindo receberia, pelo próprio `routeFact`: cada site e, nos fatos do CRM, também
 * sem site. O fato é a regra (acontecimento e referência): dois eventos com a mesma regra disputam o mesmo fato.
 * `formSites`: site de cada referência de formulário.
 */
export function sharedFacts<C extends Omit<Routed, "ativadaEm">>(connections: readonly C[], rules: ReadonlyMap<string, Rule>, formSites: ReadonlyMap<string, string>): SharedFact<C>[] {
    const open = connections.filter((item) => item.modo === "transmissao").map((origin) => ({ origin, mapeamentos: origin.mapeamentos, modo: origin.modo, siteIds: origin.siteIds, semSite: origin.semSite, ativadaEm: new Date(0) }))
    const mapped = [...new Map(open.flatMap((item) => item.mapeamentos.map(({ definitionId }) => [String(definitionId), definitionId] as const)))].flatMap(([key, definitionId]) => {
        const rule = rules.get(key)
        return rule ? [{ definitionId, acontecimento: rule.acontecimento, referencia: rule.referencia ?? null }] : []
    })
    const sites = [...new Set(open.flatMap((item) => item.siteIds.map(String)))]
    const facts = mapped.flatMap(({ acontecimento, referencia }) => {
        if (acontecimento !== "submissao_site") return [null, ...sites].map((siteId) => ({ acontecimento, referencias: [referencia], siteId }))
        const siteId = formSites.get(referencia ?? "") ?? sites.find((id) => siteReference(id) === referencia)
        // Um envio corresponde à regra do formulário dele e à do site inteiro.
        return siteId ? [{ acontecimento, referencias: [referencia, siteReference(siteId)], siteId }] : []
    })
    return facts.flatMap(({ acontecimento, referencias, siteId }) => {
        const eventos = mapped.filter((item) => item.acontecimento === acontecimento && referencias.includes(item.referencia)).map(({ definitionId }) => ({ definitionId, versao: 0, nome: "" }))
        const routes = routeFact(open, { acontecimento, eventos, ocorridaEm: ANY_FUTURE }, { formulario: acontecimento === "submissao_site", siteId })
        return routes.length > 1 ? [{ connections: routes.map((route) => route.connection.origin), semSite: siteId === null }] : []
    })
}

/** O fato de um site só vai ao vínculo que atende aquele site; os do CRM não têm site e valem em qualquer um. */
export const servesSite = ({ siteIds }: Pick<IMarketingMetaWebConnection, "siteIds">, siteId: unknown) => siteId === null || siteIds.some((id) => String(id) === String(siteId))
