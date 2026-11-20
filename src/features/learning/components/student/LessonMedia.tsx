"use client"

import type { ReactNode } from "react"
import { useLessonPlayer } from "../../hooks/useLessonPlayer"
import type { StudentLessonDetailDto } from "../../student-types"
import { LessonChapters } from "./LessonChapters"
import { LessonPlayer } from "./LessonPlayer"

interface LessonMediaProps {
    detail: StudentLessonDetailDto
    concluida: boolean
    refreshVideoUrl: () => Promise<string | null>
    onAutoCompleted: () => void
    /** Conteúdo entre o vídeo e os capítulos (ações e aviso de conclusão). */
    children?: ReactNode
}

/** Vídeo da aula e os capítulos clicáveis, ligados ao mesmo player (posição, retomada e gravação do progresso). */
export function LessonMedia({ detail, concluida, refreshVideoUrl, onAutoCompleted, children }: LessonMediaProps) {
    const { aula, capitulos, videoUrl } = detail
    const { videoRef, ...player } = useLessonPlayer({ aula, videoUrl, capitulos, concluida, refreshVideoUrl, onAutoCompleted })
    return (
        <>
            <LessonPlayer videoRef={videoRef} player={player} titulo={aula.titulo} capaUrl={aula.capaUrl} />
            {children}
            <LessonChapters capitulos={capitulos} active={player.activeChapter} onSelect={player.seekTo} />
        </>
    )
}
