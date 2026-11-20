"use client"

import { motion } from "framer-motion"
import { fadeUp } from "@/components/motion/presets"
import type { StudentLessonDto } from "../../student-types"
import { lessonState } from "../../utils/student-progress"
import { LessonRowLink } from "./LessonRowLink"
import { StateBadge } from "./StateBadge"
import { lessonHref } from "./student-paths"

/** "Aulas encontradas": as aulas que casam com a busca, cada uma com o curso e a situação. */
export function FoundLessons({ lessons }: { lessons: StudentLessonDto[] }) {
    return (
        <motion.section variants={fadeUp} initial="hidden" animate="visible" aria-labelledby="aulas-encontradas" className="space-y-3">
            <h2 id="aulas-encontradas" className="text-heading-small font-semibold text-default">
                Aulas encontradas
            </h2>
            <ul className="space-y-2">
                {lessons.map((lesson) => (
                    <li key={lesson.id}>
                        <LessonRowLink
                            href={lessonHref(lesson.cursoSlug, lesson.id)}
                            titulo={lesson.titulo}
                            capaUrl={lesson.capaUrl}
                            duracaoSegundos={lesson.duracaoSegundos}
                            subtitle={lesson.cursoTitulo}
                            badge={<StateBadge state={lessonState(lesson.progresso)} />}
                        />
                    </li>
                ))}
            </ul>
        </motion.section>
    )
}
