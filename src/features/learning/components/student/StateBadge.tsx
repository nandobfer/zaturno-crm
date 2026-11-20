import { Lozenge } from "@/components/zaturno/lozenge"
import type { LessonStateValue } from "../../student-types"
import { COURSE_STATE_LABEL, STATE_APPEARANCE, STATE_LABEL } from "../../utils/student-labels"

/** Situação da aula (Não iniciada, Em andamento, Concluída) ou do curso (… Concluído). */
export function StateBadge({ state, course = false }: { state: LessonStateValue; course?: boolean }) {
    return <Lozenge appearance={STATE_APPEARANCE[state]}>{(course ? COURSE_STATE_LABEL : STATE_LABEL)[state]}</Lozenge>
}
