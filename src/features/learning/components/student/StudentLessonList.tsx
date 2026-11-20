"use client"

import { motion } from "framer-motion"
import { listContainer, listItem } from "@/components/motion/presets"
import type { StudentLessonDto } from "../../student-types"
import { formatTotalDuration } from "../../utils/lessons-count-label"
import { lessonState } from "../../utils/student-progress"
import { LessonRowLink } from "./LessonRowLink"
import { StateBadge } from "./StateBadge"
import { lessonHref } from "./student-paths"

interface StudentLessonListProps {
    lessons: StudentLessonDto[]
    label: string
    /** Aula aberta agora (marcada). */
    currentId?: string
    /** Tela do curso: descrição da aula abaixo do título (a duração fica só no selo da capa). Sem isso, a lista fica compacta. */
    showDescription?: boolean
}

/** Aulas do curso em ordem, cada uma com capa, duração e situação. */
export function StudentLessonList({ lessons, label, currentId, showDescription = false }: StudentLessonListProps) {
    return (
        <motion.ol aria-label={label} variants={listContainer} initial="hidden" animate="visible" className="space-y-2">
            {lessons.map((lesson, index) => (
                <motion.li key={lesson.id} variants={listItem}>
                    <LessonRowLink
                        href={lessonHref(lesson.cursoSlug, lesson.id)}
                        titulo={`${index + 1}. ${lesson.titulo}`}
                        capaUrl={lesson.capaUrl}
                        duracaoSegundos={lesson.duracaoSegundos}
                        subtitle={showDescription ? undefined : lesson.duracaoSegundos > 0 ? formatTotalDuration(lesson.duracaoSegundos) : undefined}
                        description={showDescription ? lesson.descricao : undefined}
                        badge={<StateBadge state={lessonState(lesson.progresso)} />}
                        current={lesson.id === currentId}
                    />
                </motion.li>
            ))}
        </motion.ol>
    )
}
