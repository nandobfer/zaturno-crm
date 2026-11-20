import type { Coordinates } from "./maps-link"

const EARTH_RADIUS_METERS = 6_371_000

const radians = (degrees: number) => (degrees * Math.PI) / 180

/** Distância em metros entre dois pontos (haversine), arredondada. Puro: roda no servidor e no aparelho. */
export function distanceMeters(from: Coordinates, to: Coordinates): number {
    const dLat = radians(to.latitude - from.latitude)
    const dLng = radians(to.longitude - from.longitude)
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(dLng / 2) ** 2
    return Math.round(2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a))))
}

/** "180 m" ou "2,4 km". */
export function distanceLabel(meters: number): string {
    if (meters < 1000) return `${Math.round(meters)} m`
    const km = meters / 1000
    return `${km.toLocaleString("pt-BR", { maximumFractionDigits: km < 10 ? 1 : 0 })} km`
}
