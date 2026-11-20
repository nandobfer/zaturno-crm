"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { listItem } from "@/components/motion/presets"
import type { StudentCourseDto } from "../../student-types"
import { formatTotalDuration } from "../../utils/lessons-count-label"
import { lessonCountLabel, progressLabel } from "../../utils/student-labels"
import { completedCount, coursePercent, courseState, totalDurationSeconds } from "../../utils/student-progress"
import { CourseCover } from "../CourseCover"
import { CourseIcon } from "./CourseIcon"
import { CourseProgressBar } from "./CourseProgressBar"
import { StateBadge } from "./StateBadge"
import { courseHref } from "./student-paths"

/** Cartão do curso: capa, ícone, aulas e duração, barra de progresso e situação. Clicar abre o curso. */
export function StudentCourseCard({ course }: { course: StudentCourseDto }) {
    const percent = coursePercent(course.aulas)
    const duration = totalDurationSeconds(course.aulas)
    const done = completedCount(course.aulas)
    return (
        <motion.li variants={listItem} className="list-none">
            <Link
                href={courseHref(course.slug)}
                className="flex h-full flex-col gap-3 rounded-xl border border-default bg-surface-raised p-3 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2"
            >
                <CourseCover url={course.capaUrl} className="w-full" />
                <div className="flex items-start gap-2">
                    <CourseIcon name={course.icone} />
                    <h3 className="min-w-0 flex-1 text-heading-xsmall font-semibold text-default">{course.titulo}</h3>
                </div>
                {course.descricao && <p className="line-clamp-3 text-body text-subtle">{course.descricao}</p>}
                <p className="text-body text-subtle">
                    {lessonCountLabel(course.aulas.length)}
                    {duration > 0 ? ` · ${formatTotalDuration(duration)}` : ""}
                </p>
                <div className="mt-auto space-y-2">
                    <CourseProgressBar percent={percent} label={`Progresso em ${course.titulo}: ${progressLabel(done, course.aulas.length)}`} />
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-body text-subtle">{percent}%</span>
                        <StateBadge state={courseState(course.aulas)} course />
                    </div>
                </div>
            </Link>
        </motion.li>
    )
}
