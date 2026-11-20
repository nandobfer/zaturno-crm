"use client"

import Link from "next/link"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { listContainer, listItem } from "@/components/motion/presets"
import type { CompletedLessonDto } from "../../student-types"
import type { CompletedEmptyAction } from "../../utils/student-progress"
import { lessonHref } from "./student-paths"

interface CompletedLessonsListProps {
    items: CompletedLessonDto[]
    /** Botão do estado vazio ("Continuar" ou "Começar a aprender"); sem aula possível, o estado vazio fica sem botão. */
    emptyAction?: CompletedEmptyAction | null
}

/** Aulas concluídas, da mais recente para a mais antiga, com data e hora. */
export function CompletedLessonsList({ items, emptyAction }: CompletedLessonsListProps) {
    if (items.length === 0) {
        return (
            <EmptyState
                icon="star"
                title="Nenhuma aula concluída ainda"
                description="As aulas que você concluir aparecem aqui."
                action={
                    emptyAction && (
                        <Button asChild appearance="primary">
                            <Link href={lessonHref(emptyAction.aula.cursoSlug, emptyAction.aula.aulaId)}>{emptyAction.label}</Link>
                        </Button>
                    )
                }
            />
        )
    }
    return (
        <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-2">
            {items.map((item) => (
                <motion.li key={item.aulaId} variants={listItem} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-default bg-surface-raised p-3">
                    <div className="min-w-0">
                        <Link href={lessonHref(item.cursoSlug, item.aulaId)} className="text-body font-medium text-default hover:underline">
                            {item.titulo}
                        </Link>
                        <p className="text-body-small text-subtle">{item.cursoTitulo}</p>
                    </div>
                    <time dateTime={item.concluidaEm} className="text-body text-subtle">
                        {format(new Date(item.concluidaEm), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                    </time>
                </motion.li>
            ))}
        </motion.ul>
    )
}
