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

type Sites = Pick<IMarketingMetaWebConnection, "siteIds" | "semSite">
/** Sem registro de uma origem = atendida desde sempre. */
type Reach = Sites & Partial<Pick<IMarketingMetaWebConnection, "alcance">>
type Routed = Reach & Pick<IMarketingMetaWebConnection, "mapeamentos" | "modo" | "ativadaEm">

/** Leads sem site de origem: o vínculo sem sites ou o que marcou essa opção. */
const SITELESS = "sem_site"
/** Leads de um site que nenhum vínculo atende: só o vínculo sem sites. */
const UNSERVED = "demais_sites"

const reachKeys = ({ siteIds, semSite }: Sites) => [...siteIds.map(String), ...(siteIds.length === 0 || semSite ? [SITELESS] : []), ...(siteIds.length === 0 ? [UNSERVED] : [])]

/** O que já era atendido mantém a data; o que entra vale para os fatos a partir de agora. */
export function nextReach(current: Reach | null, wanted: Sites, now: Date): IMarketingMetaWebConnection["alcance"] {
    const held = new Set(current ? reachKeys(current) : [])
    const since = new Map(current?.alcance?.map(({ chave, desde }) => [chave, desde]))
    return reachKeys(wanted).map((chave) => ({ chave, desde: held.has(chave) ? (since.get(chave) ?? new Date(0)) : now }))
}

function reaches(connection: Reach, chave: string, at: Date): boolean {
    const desde = connection.alcance?.find((item) => item.chave === chave)?.desde
    return reachKeys(connection).includes(chave) && (!desde || desde.getTime() <= at.getTime())
}

/**
 * Vínculos que recebem o fato. Um envio vai só a quem atende o site dele. Um fato do CRM vai ao vínculo do site que
 * trouxe o lead ou, se nenhum o atende, aos que não têm sites; sem site de origem, aos que aceitam esses fatos. Vale o
 * alcance que o vínculo já tinha quando o fato aconteceu.
 */
export function routeFact<C extends Routed>(connections: readonly C[], fact: Fact, { formulario, siteId }: FactSite): Route<C>[] {
    const routes = connections.flatMap((connection): Route<C>[] => {
        const eventoMeta = mappedWebEvent(connection, fact)
        const modo = webModeFor(connection, fact.ocorridaEm)
        return eventoMeta && modo ? [{ connection, eventoMeta, modo }] : []
    })
    const within = (chave: string) => routes.filter(({ connection }) => reaches(connection, chave, fact.ocorridaEm))
    const own = siteId ? within(String(siteId)) : []
    if (formulario || own.length > 0) return own
    return within(siteId ? UNSERVED : SITELESS)
}

type Rule = Pick<IMarketingEventDefinition, "acontecimento" | "referencia">

export interface SharedFact<C> {
    connections: C[]
    /** Só concorrem quando o fato do CRM não tem site de origem. */
    semSite: boolean
}

/** Depois de qualquer ativação, mapeamento ou mudança de alcance: só o que está em vigor sem data de fim ainda vale. */
const ANY_FUTURE = new Date(8.64e15)

/**
 * Fatos que mais de um vínculo transmitindo receberia, pelo próprio `routeFact`: cada site e, nos fatos do CRM, também
 * sem site. O fato é a regra (acontecimento e referência): dois eventos com a mesma regra disputam o mesmo fato.
 * `formSites`: site de cada referência de formulário.
 */
export function sharedFacts<C extends Omit<Routed, "ativadaEm">>(connections: readonly C[], rules: ReadonlyMap<string, Rule>, formSites: ReadonlyMap<string, string>): SharedFact<C>[] {
    const open = connections.filter((item) => item.modo === "transmissao").map((origin) => ({ origin, mapeamentos: origin.mapeamentos, modo: origin.modo, siteIds: origin.siteIds, semSite: origin.semSite, alcance: origin.alcance, ativadaEm: new Date(0) }))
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
