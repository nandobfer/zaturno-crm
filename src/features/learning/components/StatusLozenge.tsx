import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { COURSE_STATUS_LABELS, LESSON_STATUS_LABELS } from "../constants"

const APPEARANCE: Record<string, StatusAppearance> = {
    rascunho: "neutral",
    publicado: "success",
    publicada: "success",
    arquivado: "warning",
    arquivada: "warning",
}

/** Selo de status do curso (Rascunho, Publicado, Arquivado) ou da aula (Rascunho, Publicada, Arquivada). */
export function StatusLozenge({ status, kind = "course" }: { status: string; kind?: "course" | "lesson" }) {
    const labels = (kind === "course" ? COURSE_STATUS_LABELS : LESSON_STATUS_LABELS) as Record<string, string>
    return <Lozenge appearance={APPEARANCE[status] ?? "neutral"}>{labels[status] ?? status}</Lozenge>
}
