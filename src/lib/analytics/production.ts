/** Prévias também usam a imagem standalone e NODE_ENV=production. Avaliar no servidor, em runtime. */
export function isTelemetryProduction(): boolean {
    return process.env.NODE_ENV === "production" && process.env.ZATURNO_COMPOSE_PROJECT === "zaturno"
}
