import { RESERVATION_HOURS_DEFAULT } from "../constants"

/**
 * Tempo de reserva da conversa da campanha (issue #245), em horas. Campanhas gravadas antes do campo
 * (inclusive as já aprovadas) usam o padrão de 24 horas.
 */
export function campaignReservationHours(campaign: { alocacao?: { reservaHoras?: number | null } | null } | null | undefined): number {
    const horas = campaign?.alocacao?.reservaHoras
    return typeof horas === "number" && Number.isInteger(horas) && horas > 0 ? horas : RESERVATION_HOURS_DEFAULT
}
