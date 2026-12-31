import type { IMarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import type { IGoogleMappingPeriod, IMarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import type { Impediment } from "../conversions/constants"
import { GOOGLE_LIMITS, GOOGLE_PROCESSING, type OriginKind } from "./constants"

/** Regras puras do Google Ads (ZC-98): vigência, origem e escolha do clique. */

const DAY = 86_400_000

type Versioned = Pick<IMarketingGoogleMapping, "_id" | "vigencias">

/** Configuração em vigor em [inicio, fim). */
export const periodAt = ({ vigencias }: Pick<Versioned, "vigencias">, em: Date): IGoogleMappingPeriod | null =>
    vigencias.find((item) => item.inicio.getTime() <= em.getTime() && (!item.fim || em.getTime() < item.fim.getTime())) ?? null

export interface Clicks {
    gclid?: string
    gbraid?: string
    wbraid?: string
}

/** Visita ou envio de formulário autorizado do lead, com o clique já decifrado. */
export interface AuthorizedVisit {
    siteId: string
    formId: string | null
    em: Date
    cliques: Clicks
}

export interface ActivePeriod<T extends Versioned = Versioned> {
    mapping: T
    periodo: IGoogleMappingPeriod
}

const RANK: Record<OriginKind, number> = { formulario: 2, site: 1, sites: 0 }

export function matchesOrigin({ origem }: Pick<IGoogleMappingPeriod, "origem">, visit: Pick<AuthorizedVisit, "siteId" | "formId">): boolean {
    if (origem.tipo === "sites") return true
    if (origem.tipo === "site") return String(origem.siteId) === visit.siteId
    return visit.formId !== null && String(origem.formId) === visit.formId
}

export type OriginResolution<T extends Versioned> = { tipo: "vinculos"; itens: ActivePeriod<T>[] } | { tipo: "impedido"; impedimento: Extract<Impediment, "origem_fora_do_vinculo" | "origem_ambigua"> }

/**
 * Vínculos de UM evento que valem para este lead: em cada visita, só os da origem mais específica. Se isso levar a contas
 * diferentes, ninguém recebe: o CRM não adivinha a conta nem envia a todas.
 */
export function resolveOrigin<T extends Versioned>(active: readonly ActivePeriod<T>[], visits: readonly AuthorizedVisit[]): OriginResolution<T> {
    const chosen = new Map<string, ActivePeriod<T>>()
    for (const visit of visits) {
        const matching = active.filter(({ periodo }) => matchesOrigin(periodo, visit))
        const best = Math.max(...matching.map(({ periodo }) => RANK[periodo.origem.tipo]))
        for (const item of matching) if (RANK[item.periodo.origem.tipo] === best) chosen.set(String(item.mapping._id), item)
    }
    const itens = [...chosen.values()]
    if (itens.length === 0) return { tipo: "impedido", impedimento: "origem_fora_do_vinculo" }
    if (new Set(itens.map(({ periodo }) => periodo.contaId)).size > 1) return { tipo: "impedido", impedimento: "origem_ambigua" }
    return { tipo: "vinculos", itens }
}

/** Só um tipo de clique por acontecimento, sem transformação: o gclid identifica melhor. */
export function clickOf({ gclid, gbraid, wbraid }: Clicks): Clicks | null {
    if (gclid) return { gclid }
    if (gbraid) return { gbraid }
    return wbraid ? { wbraid } : null
}

export type SignalChoice =
    | { tipo: "pronto"; clique: Clicks | null; comContato: boolean }
    | { tipo: "aguardar"; ate: Date }
    | { tipo: "impedido"; impedimento: Extract<Impediment, "sinais_insuficientes" | "clique_fora_da_janela" | "contagem_incompativel"> }

export interface SignalInput {
    periodo: Pick<IGoogleMappingPeriod, "origem" | "ecl">
    visits: readonly AuthorizedVisit[]
    janelaDias: number
    umaPorClique: boolean
    temTelefone: boolean
    ocorridaEm: Date
    now: Date
}

/** A conta dona da ação aceita dados protegidos do contato, pela última leitura do Google? */
export const acceptsContact = ({ contas }: Pick<IMarketingGoogleConnection, "contas">, contaId: string) => contas.some((item) => item.selecionada && item.conversaoContaId === contaId && item.termosAceitos && item.eclAtivo)

/**
 * O clique mais recente da origem do vínculo; sem clique, o contato protegido (só com ECL). São dois prazos: a janela da
 * ação vai do clique ao marco; o limite de importação do Google vai do clique ao envio.
 */
export function chooseSignals({ periodo, visits, janelaDias, umaPorClique, temTelefone, ocorridaEm, now }: SignalInput): SignalChoice {
    const own = visits.filter((visit) => matchesOrigin(periodo, visit) && visit.em.getTime() <= ocorridaEm.getTime()).sort((a, b) => b.em.getTime() - a.em.getTime())
    const within = (visit: AuthorizedVisit, limitDays: number) => ocorridaEm.getTime() - visit.em.getTime() < janelaDias * DAY && now.getTime() - visit.em.getTime() < limitDays * DAY
    const withClick = own.filter((visit) => clickOf(visit.cliques))
    const recent = withClick.filter((visit) => within(visit, GOOGLE_LIMITS.cliqueDias))
    const contactAllowed = periodo.ecl && temTelefone && own.length > 0
    const contact = contactAllowed && own.some((visit) => within(visit, GOOGLE_LIMITS.eclDias))
    const usable = recent.find((visit) => clickOf(visit.cliques)!.gclid || !umaPorClique)
    if (usable) {
        const ate = new Date(usable.em.getTime() + GOOGLE_PROCESSING.esperaCliqueMs)
        if (ate.getTime() > now.getTime()) return { tipo: "aguardar", ate }
        const clique = clickOf(usable.cliques)!
        // gbraid e wbraid não aceitam dados do contato no mesmo acontecimento.
        return { tipo: "pronto", clique, comContato: contact && Boolean(clique.gclid) }
    }
    if (contact) return { tipo: "pronto", clique: null, comContato: true }
    if (recent.length > 0) return { tipo: "impedido", impedimento: "contagem_incompativel" }
    return { tipo: "impedido", impedimento: withClick.length > 0 || contactAllowed ? "clique_fora_da_janela" : "sinais_insuficientes" }
}
