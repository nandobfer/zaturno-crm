import { fullDay } from "@/features/agenda/utils/format"
import type { HistoryRow } from "@/features/agenda/components/HistoryList"
import type { TaskHistoryDto } from "../types"

/** Texto de cada evento do histórico da tarefa (o repasse diz de quem para quem). */
export function taskHistoryRows(historico: readonly TaskHistoryDto[]): HistoryRow[] {
    return historico.map((entry, index) => {
        const base = { key: `${entry.tipo}-${entry.em}-${index}`, porNome: entry.porNome, em: entry.em }
        switch (entry.tipo) {
            case "criada":
                return { ...base, texto: "Tarefa criada" }
            case "repassada":
                return { ...base, texto: `Repassada de ${entry.deNome ?? "—"} para ${entry.paraNome ?? "—"}` }
            case "adiada":
                return { ...base, texto: "Prazo adiado", detalhe: entry.prazoAnterior && entry.prazoNovo ? `De ${fullDay(entry.prazoAnterior)} para ${fullDay(entry.prazoNovo)}` : null }
            case "concluida":
                return { ...base, texto: "Tarefa concluída" }
            case "reaberta":
                return { ...base, texto: "Tarefa reaberta" }
            case "cancelada":
                return { ...base, texto: "Tarefa cancelada", detalhe: entry.motivo ? `Motivo: ${entry.motivo}` : null }
            default:
                return { ...base, texto: "Tarefa editada" }
        }
    })
}
