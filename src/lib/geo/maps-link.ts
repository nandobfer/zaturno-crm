/**
 * Coordenadas coladas pelo usuário: link do Google Maps (`@lat,lng`, `?q=lat,lng`,
 * `!3dlat!4dlng`, `ll=`), link `geo:` ou o par "lat, lng" digitado. Links encurtados
 * (`maps.app.goo.gl`) não trazem coordenadas e não são resolvidos.
 */

export interface Coordinates {
    latitude: number
    longitude: number
}

const NUMBER = "(-?\\d{1,3}(?:\\.\\d+)?)"

const PATTERNS = [
    new RegExp(`!3d${NUMBER}!4d${NUMBER}`),
    new RegExp(`@${NUMBER},${NUMBER}`),
    new RegExp(`[?&](?:q|query|ll|destination|center)=${NUMBER}(?:,|%2C)\\s*${NUMBER}`, "i"),
    new RegExp(`^geo:${NUMBER},${NUMBER}`, "i"),
    new RegExp(`^\\s*${NUMBER}\\s*[,;]\\s*${NUMBER}\\s*$`),
]

const valid = (latitude: number, longitude: number) => Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180

export function parseCoordinates(text: string | null | undefined): Coordinates | null {
    const value = (text ?? "").trim()
    if (!value) return null
    for (const pattern of PATTERNS) {
        const match = pattern.exec(value)
        if (!match) continue
        const latitude = Number(match[1])
        const longitude = Number(match[2])
        if (valid(latitude, longitude)) return { latitude, longitude }
    }
    return null
}

/** Link para abrir o ponto no Google Maps (nova aba). */
export function mapsUrl(latitude: number, longitude: number): string {
    return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`
}
