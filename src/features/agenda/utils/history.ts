import type { HistoryRow } from "../components/HistoryList"
import type { AppointmentHistoryDto } from "../types"

/** Texto de cada evento do histórico do compromisso. */
export function appointmentHistoryRows(historico: readonly AppointmentHistoryDto[]): HistoryRow[] {
    return historico.map((entry, index) => {
        const base = { key: `${entry.tipo}-${entry.em}-${index}`, porNome: entry.porNome, em: entry.em }
        switch (entry.tipo) {
            case "criado":
                return { ...base, texto: "Compromisso agendado" }
            case "repassado":
                return { ...base, texto: `Repassado de ${entry.deNome ?? "—"} para ${entry.paraNome ?? "—"}` }
            case "reagendado":
                return { ...base, texto: "Reagendado", detalhe: entry.antes && entry.depois ? `De ${entry.antes} para ${entry.depois}` : null }
            case "cancelado":
                return { ...base, texto: "Compromisso cancelado", detalhe: entry.motivo ? `Motivo: ${entry.motivo}` : null }
            default:
                return { ...base, texto: "Compromisso editado" }
        }
    })
}
