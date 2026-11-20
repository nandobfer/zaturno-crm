"use client"

import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { formatMmss } from "../../utils/chapters"
import type { RefObject } from "react"
import type { LessonPlayer as LessonPlayerState } from "../../hooks/useLessonPlayer"

interface LessonPlayerProps {
    videoRef: RefObject<HTMLVideoElement | null>
    player: Omit<LessonPlayerState, "videoRef">
    titulo: string
    capaUrl: string | null
}

/** Vídeo da aula com os controles do navegador; ao retomar, mostra de onde e oferece "Assistir do início". */
export function LessonPlayer({ videoRef, player, titulo, capaUrl }: LessonPlayerProps) {
    if (player.unavailable) {
        return (
            <EmptyState
                icon="circle-alert"
                headingLevel={2}
                title="Vídeo indisponível"
                description="O arquivo desta aula não foi encontrado. Fale com o administrador do Zaturno."
                className="rounded-xl border border-default bg-surface-raised"
            />
        )
    }
    return (
        <div className="space-y-2">
            <video
                ref={videoRef}
                src={player.src ?? undefined}
                poster={capaUrl ?? undefined}
                controls
                playsInline
                preload="metadata"
                aria-label={`Vídeo da aula ${titulo}`}
                className="aspect-video w-full rounded-xl bg-black"
                {...player.videoProps}
            />
            {player.canRestart && (
                <p className="flex flex-wrap items-center gap-2 text-body text-subtle">
                    <span>{`Retomando de onde você parou (${formatMmss(player.resumedAt)}).`}</span>
                    <Button appearance="link" size="sm" onClick={player.restart}>
                        Assistir do início
                    </Button>
                </p>
            )}
        </div>
    )
}
