import type { IMarketingReference } from "@/lib/db/models/MarketingInteraction"
import type { InteractionSource } from "../../constants"
import type { VisitInput } from "../schemas"

/** Macro que a plataforma não substituiu (`{campaignid}`, `{{ad.name}}`): não é um valor. */
const MACRO = /\{[^{}]*\}/

export function cleanValue(value: string | null | undefined): string | null {
    const text = value?.trim()
    return text && !MACRO.test(text) ? text : null
}

/** Nome formado só por dígitos é um id opaco: nunca é mostrado como nome. */
export function toReference(id: string | null | undefined, nome: string | null | undefined): IMarketingReference | null {
    const cleanId = cleanValue(id)
    const cleanName = cleanValue(nome)
    if (cleanName && /^\d{6,}$/.test(cleanName)) return { id: cleanId ?? cleanName, nome: null }
    return cleanId || cleanName ? { id: cleanId, nome: cleanName } : null
}

/** Plataforma pelo identificador de clique; `utm_source` é só texto de quem criou o link. */
export function visitSource({ cliques }: VisitInput): InteractionSource {
    if (cleanValue(cliques.gclid) || cleanValue(cliques.gbraid) || cleanValue(cliques.wbraid)) return "google"
    return cleanValue(cliques.fbclid) ? "meta" : "outra"
}

export function visitClicks({ cliques }: VisitInput): Record<string, string> {
    return Object.fromEntries(Object.entries(cliques).flatMap(([key, value]) => (cleanValue(value) ? [[key, value as string]] : [])))
}

/** `_fbc` e `_fbp` servem só ao compartilhamento: sem ele, não são guardados. */
export const withoutSharedSignals = (visit: VisitInput): VisitInput => ({ ...visit, cliques: { ...visit.cliques, fbc: undefined, fbp: undefined } })

/** Visita sem parâmetro publicitário não é interação (nem orgânica). Cookies da Meta sozinhos não comprovam anúncio. */
export function isAdvertisingVisit(visit: VisitInput): boolean {
    const references = [toReference(visit.utm.id, visit.utm.campaign), toReference(visit.conjunto?.id, visit.conjunto?.nome), toReference(visit.anuncio?.id, visit.anuncio?.nome)]
    return visitSource(visit) !== "outra" || references.some(Boolean) || [visit.utm.source, visit.utm.medium, visit.utm.term, visit.utm.content].some((value) => cleanValue(value))
}
