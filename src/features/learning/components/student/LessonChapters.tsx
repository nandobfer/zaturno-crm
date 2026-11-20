"use client"

import { cn } from "@/lib/utils"
import { formatMmss } from "../../utils/chapters"

interface LessonChaptersProps {
    capitulos: ReadonlyArray<{ titulo: string; inicioSegundos: number }>
    active: number
    onSelect: (seconds: number) => void
}

/** Capítulos clicáveis da aula, com o atual marcado enquanto o vídeo toca. Sem capítulos, o bloco não aparece. */
export function LessonChapters({ capitulos, active, onSelect }: LessonChaptersProps) {
    if (capitulos.length === 0) return null
    return (
        <section aria-labelledby="aula-capitulos" className="space-y-2">
            <h2 id="aula-capitulos" className="text-heading-small font-semibold text-default">
                Capítulos
            </h2>
            <ol className="grid gap-1 sm:grid-cols-2">
                {capitulos.map((chapter, index) => (
                    <li key={`${chapter.inicioSegundos}-${index}`}>
                        <button
                            type="button"
                            onClick={() => onSelect(chapter.inicioSegundos)}
                            aria-current={index === active ? "true" : undefined}
                            className={cn(
                                "flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left text-body transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                                index === active ? "border-brand bg-selected font-medium text-brand" : "border-default bg-surface-raised text-default hover:bg-neutral-subtle-hovered",
                            )}
                        >
                            <span className="tabular-nums text-subtle">{formatMmss(chapter.inicioSegundos)}</span>
                            <span className="min-w-0 flex-1 truncate">{chapter.titulo}</span>
                        </button>
                    </li>
                ))}
            </ol>
        </section>
    )
}
