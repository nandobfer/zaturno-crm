"use client"

import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Icon } from "@/components/zaturno/icons/icon"
import { fadeUp } from "@/components/motion/presets"
import type { StudentLessonDto } from "../../student-types"
import { COURSES_LIST_PATH, lessonHref } from "./student-paths"

interface LessonCompletionNoticeProps {
    visible: boolean
    next: StudentLessonDto | null
}

/** Aviso animado ao concluir: leva à próxima aula; na última, "Aula concluída! Você terminou este curso.". */
export function LessonCompletionNotice({ visible, next }: LessonCompletionNoticeProps) {
    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    key="notice"
                    variants={fadeUp}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    role="status"
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-success bg-success p-3 text-success"
                >
                    <Icon name="circle-check" size="md" />
                    <p className="min-w-0 flex-1 text-body font-medium">
                        {next ? `Aula concluída! Próxima aula: ${next.titulo}` : "Aula concluída! Você terminou este curso."}
                    </p>
                    <Button asChild appearance="default" size="sm">
                        <Link href={next ? lessonHref(next.cursoSlug, next.id) : COURSES_LIST_PATH}>{next ? "Próxima aula" : "Ver outros cursos"}</Link>
                    </Button>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
