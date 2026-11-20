import { distanceLabel } from "@/lib/geo/distance"
import type { VisitDto } from "../types"

/** Textos das listas de visitas (issue #51, puro). */

const timeFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })

export const timeOfIso = (iso: string) => timeFormat.format(new Date(iso))

/** "28/10/2026 · 09:30" (check-in) ou "28/10/2026 · 14:00 planejada". */
export function visitWhenText(visit: Pick<VisitDto, "data" | "checkin" | "planejadaInicio">): string {
    const day = `${visit.data.slice(8, 10)}/${visit.data.slice(5, 7)}/${visit.data.slice(0, 4)}`
    if (visit.checkin) return `${day} · ${timeOfIso(visit.checkin.em)}`
    if (visit.planejadaInicio) return `${day} · ${visit.planejadaInicio} planejada`
    return day
}

/** "180 m", "2,4 km fora do raio", "Só foto" ou "—". */
export function visitDistanceText(visit: Pick<VisitDto, "checkin">): string {
    const checkin = visit.checkin
    if (!checkin) return "—"
    if (!checkin.localizacao) return "Só foto"
    if (checkin.distanciaMetros === null) return checkin.definiuLocalizacaoCliente ? "Definiu a localização do cliente" : "—"
    return `${distanceLabel(checkin.distanciaMetros)}${checkin.foraDoRaio ? " · fora do raio" : ""}`
}
