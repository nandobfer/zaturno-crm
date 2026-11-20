"use client"

import { motion } from "framer-motion"
import { listContainer } from "@/components/motion/presets"
import type { StudentCourseDto } from "../../student-types"
import { StudentCourseCard } from "./StudentCourseCard"

/** Cartões dos cursos, entrando em sequência. */
export function StudentCourseGrid({ courses, label }: { courses: StudentCourseDto[]; label: string }) {
    return (
        <motion.ul aria-label={label} variants={listContainer} initial="hidden" animate="visible" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {courses.map((course) => (
                <StudentCourseCard key={course.id} course={course} />
            ))}
        </motion.ul>
    )
}
