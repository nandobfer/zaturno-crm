"use client"

import type { DragHandleProps } from "@/components/crm/sortable-list"
import type { LessonDto } from "../types"
import { formatMmss } from "../utils/chapters"
import { screensLabel } from "../utils/crm-screens"
import { CourseCover } from "./CourseCover"
import { StatusLozenge } from "./StatusLozenge"

interface LessonRowProps {
    lesson: LessonDto
    number: number
    drag: DragHandleProps
    onOpen: () => void
}

/** Linha da aula: alça, número, capa com a duração, título, telas que ensina (ou "Sem vídeo") e status. */
export function LessonRow({ lesson, number, drag, onOpen }: LessonRowProps) {
    return (
        <div className="flex items-center gap-3 rounded-xl border border-default bg-surface-raised p-3">
            {drag.handle}
            <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2">
                <span className="w-6 shrink-0 text-center text-heading-xsmall font-semibold text-subtle">{number}</span>
                <CourseCover url={lesson.capaUrl} badge={lesson.video ? formatMmss(lesson.video.duracaoSegundos) : undefined} />
                <div className="min-w-[10rem] flex-1">
                    <p className="text-heading-xsmall font-semibold text-default">{lesson.titulo || "Aula sem título"}</p>
                    <p className="text-body text-subtle">{lesson.video ? screensLabel(lesson.telas) : "Sem vídeo"}</p>
                </div>
                <StatusLozenge status={lesson.status} kind="lesson" />
            </button>
        </div>
    )
}
