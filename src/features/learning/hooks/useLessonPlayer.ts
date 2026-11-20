"use client"

import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { POSITION_SAVE_INTERVAL_MS } from "../constants"
import type { StudentLessonDto } from "../student-types"
import { applyProgressToCache, withPosition } from "../utils/student-cache"
import { resumePosition } from "../utils/student-progress"
import { studentKeys } from "./learning-keys"
import { sendPositionOnLeave } from "./student-api"
import { useSaveLessonPosition } from "./useStudentMutations"

/** Janela mínima entre duas renovações da URL: dois erros seguidos dentro dela = arquivo indisponível. */
const RENEW_WINDOW_MS = 5_000

interface LessonPlayerOptions {
    aula: StudentLessonDto
    videoUrl: string | null
    capitulos: ReadonlyArray<{ titulo: string; inicioSegundos: number }>
    /** A aula já está concluída (para avisar só a conclusão automática nova). */
    concluida: boolean
    /** Pede uma URL assinada nova (a anterior expirou); `null` se não houver. */
    refreshVideoUrl: () => Promise<string | null>
    /** O servidor concluiu a aula sozinho (90% do vídeo). */
    onAutoCompleted: () => void
}

export interface LessonPlayer {
    videoRef: RefObject<HTMLVideoElement | null>
    src: string | null
    unavailable: boolean
    /** Posição (s) em que o vídeo retomou, ou 0 quando começa do início. */
    resumedAt: number
    canRestart: boolean
    restart: () => void
    seekTo: (seconds: number) => void
    activeChapter: number
    videoProps: {
        onLoadedMetadata: () => void
        onTimeUpdate: () => void
        onPlay: () => void
        onPause: () => void
        onEnded: () => void
        onError: () => void
    }
}

/**
 * Toda a lógica do player da aula (a tela só desenha):
 * - retoma de onde parou (entre 5 s e duração − 10 s; aula concluída começa do início) e oferece "Assistir do início";
 * - grava a posição e o ponto mais adiante a cada 10 s tocando, ao pausar, ao terminar e ao sair da página;
 * - avisa quando o servidor conclui a aula sozinha (90%);
 * - capítulo atual pelo tempo do vídeo;
 * - URL assinada expirada (erro de carregamento): pede uma nova e volta à posição em que estava.
 */
export function useLessonPlayer({ aula, videoUrl, capitulos, concluida, refreshVideoUrl, onAutoCompleted }: LessonPlayerOptions): LessonPlayer {
    const videoRef = useRef<HTMLVideoElement | null>(null)
    const save = useSaveLessonPosition()
    const queryClient = useQueryClient()
    // Calculado uma vez por aula: gravar a posição depois não pode "retomar" de novo nem mexer no vídeo.
    const [resumedAt] = useState(() => resumePosition(aula))
    const [canRestart, setCanRestart] = useState(resumedAt > 0)
    const [src, setSrc] = useState(videoUrl)
    const [unavailable, setUnavailable] = useState(!videoUrl)
    const [activeChapter, setActiveChapter] = useState(-1)

    const furthest = useRef(aula.progresso?.maisAdianteSegundos ?? 0)
    const lastSaved = useRef({ position: -1, ahead: -1 })
    // Só grava depois de a pessoa dar o play: abrir a aula e sair não gera gravação.
    const touched = useRef(false)
    const pendingSeek = useRef<number | null>(resumedAt > 0 ? resumedAt : null)
    const timer = useRef<ReturnType<typeof setInterval> | null>(null)
    const renewing = useRef(false)
    const lastRenewal = useRef(0)
    const completedRef = useRef(concluida)
    const notifyRef = useRef(onAutoCompleted)
    const aulaId = aula.id

    // Última posição conhecida: ao desmontar a tela o elemento <video> já saiu e `videoRef` está nulo.
    const knownPosition = useRef(Math.floor(aula.progresso?.posicaoSegundos ?? 0))

    const snapshot = useCallback(() => {
        const video = videoRef.current
        if (video) knownPosition.current = Math.max(0, Math.floor(video.currentTime || 0))
        furthest.current = Math.max(furthest.current, knownPosition.current)
        return { posicaoSegundos: knownPosition.current, maisAdianteSegundos: furthest.current }
    }, [])

    const flush = useCallback(() => {
        const current = snapshot()
        if (!touched.current || (current.posicaoSegundos === 0 && current.maisAdianteSegundos === 0)) return
        if (current.posicaoSegundos === lastSaved.current.position && current.maisAdianteSegundos === lastSaved.current.ahead) return
        lastSaved.current = { position: current.posicaoSegundos, ahead: current.maisAdianteSegundos }
        save.mutate(
            { aulaId, ...current },
            {
                onSuccess: (progress) => {
                    if (progress.concluida && !completedRef.current) {
                        completedRef.current = true
                        notifyRef.current()
                    }
                },
            },
        )
    }, [aulaId, save, snapshot])
    const flushRef = useRef(flush)
    // Os "últimos valores" entram depois do render (efeito), nunca durante ele.
    useEffect(() => {
        completedRef.current = concluida
        notifyRef.current = onAutoCompleted
        flushRef.current = flush
    })

    const stopTimer = useCallback(() => {
        if (timer.current) clearInterval(timer.current)
        timer.current = null
    }, [])

    const leave = useCallback(() => {
        const current = snapshot()
        if (!touched.current || (current.posicaoSegundos === 0 && current.maisAdianteSegundos === 0)) return
        if (current.posicaoSegundos === lastSaved.current.position && current.maisAdianteSegundos === lastSaved.current.ahead) return
        sendPositionOnLeave(aulaId, current)
    }, [aulaId, snapshot])

    // Ao sair da aula, o cache passa a ter onde a pessoa parou (aula, curso, catálogo): reabrir a aula retoma dali e o
    // Início mostra "Continue de onde parou", mesmo dentro do `staleTime`. As consultas ficam velhas para refazer ao voltar.
    const remember = useCallback(() => {
        const current = snapshot()
        if (!touched.current || (current.posicaoSegundos === 0 && current.maisAdianteSegundos === 0)) return
        queryClient.setQueriesData({ queryKey: studentKeys.all }, (data: unknown) =>
            applyProgressToCache(data, aulaId, withPosition(current.posicaoSegundos, current.maisAdianteSegundos)),
        )
        void queryClient.invalidateQueries({ queryKey: studentKeys.all, refetchType: "none" })
    }, [aulaId, queryClient, snapshot])

    useEffect(() => {
        const onHide = () => {
            if (document.visibilityState === "hidden") leave()
        }
        window.addEventListener("pagehide", leave)
        document.addEventListener("visibilitychange", onHide)
        return () => {
            window.removeEventListener("pagehide", leave)
            document.removeEventListener("visibilitychange", onHide)
            stopTimer()
            leave()
            remember()
        }
    }, [leave, remember, stopTimer])

    const handleLoadedMetadata = useCallback(() => {
        const video = videoRef.current
        if (video && pendingSeek.current !== null) {
            video.currentTime = pendingSeek.current
            pendingSeek.current = null
        }
    }, [])

    const handleTimeUpdate = useCallback(() => {
        const video = videoRef.current
        if (!video) return
        const time = video.currentTime || 0
        knownPosition.current = Math.max(0, Math.floor(time))
        furthest.current = Math.max(furthest.current, knownPosition.current)
        let index = -1
        capitulos.forEach((chapter, position) => {
            if (chapter.inicioSegundos <= time) index = position
        })
        setActiveChapter(index)
    }, [capitulos])

    const handlePlay = useCallback(() => {
        touched.current = true
        stopTimer()
        timer.current = setInterval(() => flushRef.current(), POSITION_SAVE_INTERVAL_MS)
    }, [stopTimer])

    const handlePause = useCallback(() => {
        stopTimer()
        flush()
    }, [flush, stopTimer])

    const handleError = useCallback(async () => {
        const video = videoRef.current
        if (renewing.current) return
        const at = Math.floor(video?.currentTime || 0)
        const now = Date.now()
        if (now - lastRenewal.current < RENEW_WINDOW_MS) {
            setUnavailable(true)
            return
        }
        lastRenewal.current = now
        renewing.current = true
        try {
            const fresh = await refreshVideoUrl()
            if (!fresh) {
                setUnavailable(true)
                return
            }
            pendingSeek.current = at > 0 ? at : null
            setSrc(fresh)
        } catch {
            setUnavailable(true)
        } finally {
            renewing.current = false
        }
    }, [refreshVideoUrl])

    const restart = useCallback(() => {
        const video = videoRef.current
        if (video) video.currentTime = 0
        setCanRestart(false)
    }, [])

    const seekTo = useCallback((seconds: number) => {
        const video = videoRef.current
        if (!video) return
        video.currentTime = seconds
        void video.play?.()?.catch?.(() => undefined)
    }, [])

    return {
        videoRef,
        src,
        unavailable,
        resumedAt,
        canRestart,
        restart,
        seekTo,
        activeChapter,
        videoProps: { onLoadedMetadata: handleLoadedMetadata, onTimeUpdate: handleTimeUpdate, onPlay: handlePlay, onPause: handlePause, onEnded: handlePause, onError: () => void handleError() },
    }
}
