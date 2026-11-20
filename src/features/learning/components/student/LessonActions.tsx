"use client"

import { useState } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { shakeOnError } from "@/components/motion/presets"
import { useToggleLessonCompletion } from "../../hooks/useStudentMutations"
import type { StudentLessonDto } from "../../student-types"
import { COURSES_LIST_PATH, lessonHref } from "./student-paths"

interface LessonActionsProps {
    aulaId: string
    concluida: boolean
    next: StudentLessonDto | null
    /** Avisa a tela se a conclusão foi marcada (mostra o aviso) ou desmarcada (esconde). */
    onToggled: (concluida: boolean) => void
}

/**
 * "Marcar como concluída" / "Desmarcar conclusão" (resposta otimista: o botão muda na hora e, se o servidor recusar,
 * volta com uma sacudida e um toast) e "Próxima aula" (na última, "Ver outros cursos").
 */
export function LessonActions({ aulaId, concluida, next, onToggled }: LessonActionsProps) {
    const toggle = useToggleLessonCompletion()
    const [reverted, setReverted] = useState(0)

    const onClick = () => {
        const target = !concluida
        onToggled(target)
        toggle.mutate(
            { aulaId, concluida: target },
            {
                onError: () => {
                    onToggled(concluida)
                    setReverted((count) => count + 1)
                },
            },
        )
    }

    return (
        <div className="flex flex-wrap items-center gap-2">
            <motion.div key={reverted} animate={reverted > 0 ? shakeOnError : undefined}>
                <Button appearance={concluida ? "default" : "primary"} iconBefore="check" onClick={onClick} isLoading={toggle.isPending} loadingLabel="Salvando">
                    {concluida ? "Desmarcar conclusão" : "Marcar como concluída"}
                </Button>
            </motion.div>
            <Button asChild appearance="default">
                <Link href={next ? lessonHref(next.cursoSlug, next.id) : COURSES_LIST_PATH}>{next ? "Próxima aula" : "Ver outros cursos"}</Link>
            </Button>
        </div>
    )
}
