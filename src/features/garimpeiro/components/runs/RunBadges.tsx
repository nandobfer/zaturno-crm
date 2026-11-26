"use client"

import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { RUN_RESULT_LABELS, RUN_STATUS_LABELS, type GarimpeiroRunResult, type GarimpeiroRunStatus } from "../../constants"

const STATUS_APPEARANCE: Record<GarimpeiroRunStatus, StatusAppearance> = { na_fila: "neutral", executando: "information", concluida: "success", recusada: "warning", erro: "danger" }
const RESULT_APPEARANCE: Record<GarimpeiroRunResult, StatusAppearance> = { entregue: "success", sem_resultado: "neutral", falha: "danger" }

export function RunStatusBadge({ status }: { status: GarimpeiroRunStatus }) {
    return <Lozenge appearance={STATUS_APPEARANCE[status]}>{RUN_STATUS_LABELS[status]}</Lozenge>
}

export function RunResultBadge({ resultado }: { resultado: GarimpeiroRunResult }) {
    return (
        <Lozenge appearance={RESULT_APPEARANCE[resultado]} isBold={resultado === "entregue"}>
            {RUN_RESULT_LABELS[resultado]}
        </Lozenge>
    )
}

export const formatDuration = (ms: number | null) => {
    if (ms === null) return "—"
    const seconds = Math.round(ms / 1000)
    return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}
