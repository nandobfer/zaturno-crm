"use client"

import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import type { StudentStatsDto } from "../../student-types"
import { ofCoursesLabel, ofLessonsLabel, ofMinutesLabel } from "../../utils/student-labels"

const ITEMS: Array<{ key: "aulasConcluidas" | "cursosConcluidos" | "minutosAssistidos"; label: string; total: (stats: StudentStatsDto) => string }> = [
    { key: "aulasConcluidas", label: "Aulas concluídas", total: (stats) => ofLessonsLabel(stats.aulasTotal) },
    { key: "cursosConcluidos", label: "Cursos concluídos", total: (stats) => ofCoursesLabel(stats.cursosTotal) },
    { key: "minutosAssistidos", label: "Minutos assistidos", total: (stats) => ofMinutesLabel(stats.minutosTotal) },
]

/** Os três números do início (animados quando mudam), cada um com o total. Só contam cursos liberados para a pessoa. */
export function StudentStats({ stats }: { stats: StudentStatsDto }) {
    return (
        <dl className="grid gap-3 sm:grid-cols-3">
            {ITEMS.map((item) => (
                <div key={item.key} className="rounded-xl border border-default bg-surface-raised p-4">
                    <dt className="text-body text-subtle">{item.label}</dt>
                    <dd className="text-heading-medium font-semibold text-default">
                        <AnimatedNumber value={stats[item.key]} />
                    </dd>
                    <dd className="text-body-small text-subtle">{item.total(stats)}</dd>
                </div>
            ))}
        </dl>
    )
}
